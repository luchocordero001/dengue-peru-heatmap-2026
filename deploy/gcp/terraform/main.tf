# =============================================================================
# DGE Dengue Heatmap Perú — Infraestructura GCP (Terraform >= 1.5)
# Componentes:
#   - Artifact Registry (imágenes web y job semanal)
#   - GCS Bucket analítico + procesados (versioning, lifecycle, UBLA)
#   - Cloud Run Service (visor web Nginx Alpine con gzip_static)
#   - Cloud Run Job (pipeline semanal DGE -> ST-DBSCAN -> staging -> GCS)
#   - Cloud Scheduler (lunes 06:00 America/Lima)
#   - BigQuery Dataset + External Tables (clusters & regimes JSONL.GZ)
#   - IAM de mínimo privilegio con cuentas de servicio dedicadas
# =============================================================================

terraform {
  required_version = ">= 1.5.0"
  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 5.30"
    }
  }
}

provider "google" {
  project = var.project_id
  region  = var.region
}

locals {
  bucket_name = var.bucket_name != "" ? var.bucket_name : "${var.project_id}-dge-dengue-${var.environment}"
  labels = {
    project     = "dge-dengue-heatmap"
    environment = var.environment
    managed_by  = "terraform"
  }
}

# -----------------------------------------------------------------------------
# APIs necesarias
# -----------------------------------------------------------------------------
resource "google_project_service" "apis" {
  for_each = toset([
    "run.googleapis.com",
    "storage.googleapis.com",
    "bigquery.googleapis.com",
    "cloudscheduler.googleapis.com",
    "artifactregistry.googleapis.com",
    "iam.googleapis.com",
  ])
  project            = var.project_id
  service            = each.value
  disable_on_destroy = false
}

# -----------------------------------------------------------------------------
# Artifact Registry
# -----------------------------------------------------------------------------
resource "google_artifact_registry_repository" "docker_repo" {
  location      = var.region
  repository_id = "dge-dengue-${var.environment}"
  description   = "Imágenes Docker de DGE Dengue Heatmap Perú (web Nginx + job semanal ST-DBSCAN)."
  format        = "DOCKER"
  labels        = local.labels
  depends_on    = [google_project_service.apis]
}

# -----------------------------------------------------------------------------
# Cuentas de servicio (mínimo privilegio)
# -----------------------------------------------------------------------------
resource "google_service_account" "web_sa" {
  account_id   = "dge-dengue-web-${var.environment}"
  display_name = "DGE Dengue Web (Cloud Run Service)"
}

resource "google_service_account" "job_sa" {
  account_id   = "dge-dengue-job-${var.environment}"
  display_name = "DGE Dengue Weekly Job (Cloud Run Job)"
}

resource "google_service_account" "scheduler_sa" {
  account_id   = "dge-dengue-sched-${var.environment}"
  display_name = "DGE Dengue Cloud Scheduler Invoker"
}

# -----------------------------------------------------------------------------
# GCS Bucket analítico + web procesado
# -----------------------------------------------------------------------------
resource "google_storage_bucket" "analytics" {
  name                        = local.bucket_name
  location                    = var.region
  storage_class               = "STANDARD"
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"
  labels                      = local.labels

  versioning {
    enabled = true
  }

  # Snapshots crudos -> Nearline tras 30d -> Coldline tras 90d -> Archive tras 365d
  lifecycle_rule {
    condition {
      age            = 30
      matches_prefix = ["raw/"]
    }
    action {
      type          = "SetStorageClass"
      storage_class = "NEARLINE"
    }
  }

  lifecycle_rule {
    condition {
      age            = var.raw_retention_days
      matches_prefix = ["raw/"]
    }
    action {
      type          = "SetStorageClass"
      storage_class = "COLDLINE"
    }
  }

  lifecycle_rule {
    condition {
      age            = 365
      matches_prefix = ["raw/"]
    }
    action {
      type          = "SetStorageClass"
      storage_class = "ARCHIVE"
    }
  }

  # Analítica histórica -> versiones no actuales a Coldline y limpieza de > 5 versiones
  lifecycle_rule {
    condition {
      age            = var.analytics_coldline_days
      with_state     = "ARCHIVED"
      matches_prefix = ["analytics/"]
    }
    action {
      type          = "SetStorageClass"
      storage_class = "COLDLINE"
    }
  }

  lifecycle_rule {
    condition {
      num_newer_versions = 5
      with_state         = "ARCHIVED"
    }
    action {
      type = "Delete"
    }
  }

  cors {
    origin          = ["*"]
    method          = ["GET", "HEAD"]
    response_header = ["Content-Type", "Content-Encoding", "ETag", "Cache-Control"]
    max_age_seconds = 3600
  }

  depends_on = [google_project_service.apis]
}

# IAM del bucket: web solo lectura; job lectura/escritura
resource "google_storage_bucket_iam_member" "web_bucket_viewer" {
  bucket = google_storage_bucket.analytics.name
  role   = "roles/storage.objectViewer"
  member = "serviceAccount:${google_service_account.web_sa.email}"
}

resource "google_storage_bucket_iam_member" "job_bucket_admin" {
  bucket = google_storage_bucket.analytics.name
  role   = "roles/storage.objectUser"
  member = "serviceAccount:${google_service_account.job_sa.email}"
}

# -----------------------------------------------------------------------------
# Cloud Run Service (Web Nginx Alpine con gzip_static)
# -----------------------------------------------------------------------------
resource "google_cloud_run_v2_service" "web" {
  name     = "dge-dengue-web-${var.environment}"
  location = var.region
  ingress  = "INGRESS_TRAFFIC_ALL"
  labels   = local.labels

  template {
    service_account = google_service_account.web_sa.email
    scaling {
      min_instance_count = 0
      max_instance_count = 5
    }
    containers {
      image = var.web_image
      ports {
        container_port = 8080
      }
      resources {
        limits = {
          cpu    = "1"
          memory = "512Mi"
        }
        cpu_idle = true
      }
      startup_probe {
        http_get {
          path = "/healthz"
          port = 8080
        }
        initial_delay_seconds = 2
        period_seconds        = 5
        failure_threshold     = 6
      }
      liveness_probe {
        http_get {
          path = "/healthz"
          port = 8080
        }
        period_seconds = 30
      }
    }
  }

  depends_on = [google_project_service.apis]
}

resource "google_cloud_run_v2_service_iam_member" "web_public" {
  count    = var.allow_unauthenticated ? 1 : 0
  name     = google_cloud_run_v2_service.web.name
  location = var.region
  role     = "roles/run.invoker"
  member   = "allUsers"
}

# -----------------------------------------------------------------------------
# Cloud Run Job (Actualización semanal)
# -----------------------------------------------------------------------------
resource "google_cloud_run_v2_job" "weekly_pipeline" {
  name     = "dge-dengue-weekly-job-${var.environment}"
  location = var.region
  labels   = local.labels

  template {
    task_count = 1
    template {
      service_account = google_service_account.job_sa.email
      timeout         = "1800s"
      max_retries     = 2
      containers {
        image = var.job_image
        env {
          name  = "GCS_BUCKET"
          value = google_storage_bucket.analytics.name
        }
        env {
          name  = "SKIP_EXTRACT"
          value = "0"
        }
        env {
          name  = "WORKERS"
          value = "2"
        }
        resources {
          limits = {
            cpu    = "2"
            memory = "2Gi"
          }
        }
      }
    }
  }

  depends_on = [google_project_service.apis]
}

resource "google_cloud_run_v2_job_iam_member" "scheduler_invokes_job" {
  name     = google_cloud_run_v2_job.weekly_pipeline.name
  location = var.region
  role     = "roles/run.invoker"
  member   = "serviceAccount:${google_service_account.scheduler_sa.email}"
}

# -----------------------------------------------------------------------------
# Cloud Scheduler (lunes 06:00 America/Lima)
# -----------------------------------------------------------------------------
resource "google_cloud_scheduler_job" "weekly_trigger" {
  name        = "dge-dengue-weekly-trigger-${var.environment}"
  description = "Dispara el Cloud Run Job semanal de extracción DGE + ST-DBSCAN + export GCS."
  region      = var.region
  schedule    = var.schedule_cron
  time_zone   = var.schedule_timezone

  http_target {
    http_method = "POST"
    uri         = "https://${var.region}-run.googleapis.com/apis/run.googleapis.com/v1/namespaces/${var.project_id}/jobs/${google_cloud_run_v2_job.weekly_pipeline.name}:run"
    oauth_token {
      service_account_email = google_service_account.scheduler_sa.email
    }
  }

  retry_config {
    retry_count          = 2
    min_backoff_duration = "60s"
  }

  depends_on = [google_cloud_run_v2_job_iam_member.scheduler_invokes_job]
}

# -----------------------------------------------------------------------------
# BigQuery Dataset + External Tables (zero-copy sobre GCS JSONL.GZ)
# -----------------------------------------------------------------------------
resource "google_bigquery_dataset" "dge_analytics" {
  dataset_id  = "dge_dengue_analytics"
  description = "Analítica epidemiológica de focos ST-DBSCAN y regímenes BWh/FEN (Perú 2026)."
  location    = var.region
  labels      = local.labels
  depends_on  = [google_project_service.apis]
}

resource "google_bigquery_table" "clusters_ext" {
  dataset_id          = google_bigquery_dataset.dge_analytics.dataset_id
  table_id            = "clusters_2026_weekly"
  description         = "Tabla externa NDJSON.gz (1 fila por clúster-semana) generada solo sobre domicilios georreferenciados."
  deletion_protection = false
  schema              = file("${path.module}/../schemas/clusters_bq_schema.json")

  external_data_configuration {
    autodetect    = false
    source_format = "NEWLINE_DELIMITED_JSON"
    compression   = "GZIP"
    source_uris   = ["gs://${google_storage_bucket.analytics.name}/analytics/clusters/*.jsonl.gz"]
  }
}

resource "google_bigquery_table" "regimes_ext" {
  dataset_id          = google_bigquery_dataset.dge_analytics.dataset_id
  table_id            = "regimes_2026_weekly"
  description         = "Tabla externa NDJSON.gz de estado de régimen BWh/FEN/anti-percolación por distrito-semana."
  deletion_protection = false
  schema              = file("${path.module}/../schemas/regimes_bq_schema.json")

  external_data_configuration {
    autodetect    = false
    source_format = "NEWLINE_DELIMITED_JSON"
    compression   = "GZIP"
    source_uris   = ["gs://${google_storage_bucket.analytics.name}/analytics/regimes/*.jsonl.gz"]
  }
}
