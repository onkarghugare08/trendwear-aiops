variable "region" {
  description = "AWS region"
  type        = string
  default     = "us-west-2"
}

variable "name" {
  description = "Name of the load balancer and related resources"
  type        = string
  default     = "trendwear"
}

variable "alert_email" {
  description = "Email for CloudWatch alarms. Leave empty to create alarms without email."
  type        = string
  default     = ""
}
