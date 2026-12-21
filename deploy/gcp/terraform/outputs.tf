output "gcs_bucket_name" {
  description = "Nombre del bucket analítico y de assets procesados."
  value       = google_storage_bucket.analytics.name
}

output "gcs_bucket_url" {
  description = "URI base del GCS Bucket."
  value       = "gs://${google_storage_bucket.analytics.name}"
}

output "cloud_run_web_url" {
  description = "URL HTTPS pública del visor web en Cloud Run."
  value       = google_cloud_run_v2_service.web.uri
}

output "cloud_run_job_name" {
  description = "Nombre del Cloud Run Job semanal."
  value       = google_cloud_run_v2_job.weekly_pipeline.name
}

output "bigquery_dataset_id" {
  description = "ID del dataset BigQuery analítico."
  value       = google_bigquery_dataset.dge_analytics.dataset_id
}

output "bigquery_clusters_table" {
  description = "Tabla externa BigQuery sobre analytics/clusters/*.jsonl.gz."
  value       = "${var.project_id}.${google_bigquery_dataset.dge_analytics.dataset_id}.${google_bigquery_table.clusters_ext.table_id}"
}

output "bigquery_regimes_table" {
  description = "Tabla externa BigQuery sobre analytics/regimes/*.jsonl.gz."
  value       = "${var.project_id}.${google_bigquery_dataset.dge_analytics.dataset_id}.${google_bigquery_table.regimes_ext.table_id}"
}

output "scheduler_job_name" {
  description = "Nombre del job de Cloud Scheduler semanal."
  value       = google_cloud_scheduler_job.weekly_trigger.name
}

output "artifact_registry_repo" {
  description = "Repositorio Artifact Registry para imágenes Docker."
  value       = "${var.region}-docker.pkg.dev/${var.project_id}/${google_artifact_registry_repository.docker_repo.repository_id}"
}
