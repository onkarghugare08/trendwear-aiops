variable "region" {
  description = "AWS region"
  type        = string
  default     = "us-west-2"
}

variable "name" {
  description = "Name used for the cluster and related resources"
  type        = string
  default     = "trendwear"
}

variable "kubernetes_version" {
  description = "EKS Kubernetes version"
  type        = string
  default     = "1.36"
}

variable "github_oidc_subject" {
  description = "Prefix of the identity GitHub Actions presents to AWS. Find it with: gh api repos/OWNER/NAME/actions/oidc/customization/sub -q .sub_claim_prefix"
  type        = string
  default     = "repo:onkarghugare08@181204241/trendwear-aiops@1512711558"
}

variable "alert_email" {
  description = "Email for budget alerts. Leave empty to skip them."
  type        = string
  default     = ""
}

variable "monthly_budget_usd" {
  description = "Send an email when the account's monthly cost passes this amount"
  type        = number
  default     = 25
}
