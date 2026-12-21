variable "project_id" {
  description = "ID del proyecto GCP donde se desplegará DGE Dengue Heatmap Perú."
  type        = string
}

variable "region" {
  description = "Región GCP principal (us-central1 o southamerica-east1)."
  type        = string
  default     = "southamerica-east1"
}

variable "environment" {
  description = "Ambiente de despliegue (prod, staging, dev)."
  type        = string
  default     = "prod"
}

variable "bucket_name" {
  description = "Nombre globalmente único del GCS Bucket analítico + web. Si está vacío, usa <project_id>-dge-dengue-<env>."
  type        = string
  default     = ""
}

variable "web_image" {
  description = "Imagen Docker de Artifact Registry para el servicio web Cloud Run."
  type        = string
}

variable "job_image" {
  description = "Imagen Docker de Artifact Registry para el Cloud Run Job semanal."
  type        = string
}

variable "schedule_cron" {
  description = "Expresión cron para actualización semanal (lunes 06:00 hora Perú)."
  type        = string
  default     = "0 6 * * 1"
}

variable "schedule_timezone" {
  description = "Zona horaria IANA para Cloud Scheduler."
  type        = string
  default     = "America/Lima"
}

variable "allow_unauthenticated" {
  description = "Permitir acceso público al visor web en Cloud Run."
  type        = bool
  default     = true
}

variable "raw_retention_days" {
  description = "Días antes de archivar snapshots raw/ en Nearline/Coldline."
  type        = number
  default     = 90
}

variable "analytics_coldline_days" {
  description = "Días antes de mover versiones antiguas de analytics/ a Coldline."
  type        = number
  default     = 180
}
