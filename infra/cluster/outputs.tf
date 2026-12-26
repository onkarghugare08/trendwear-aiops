output "region" {
  description = "AWS region"
  value       = var.region
}

output "cluster_name" {
  description = "EKS cluster name"
  value       = module.eks.cluster_name
}

output "vpc_id" {
  description = "VPC the cluster runs in"
  value       = module.vpc.vpc_id
}

output "registry" {
  description = "ECR registry address"
  value       = split("/", aws_ecr_repository.app["trendwear-backend"].repository_url)[0]
}

output "github_role_arn" {
  description = "Role GitHub Actions uses to push images"
  value       = aws_iam_role.github.arn
}
