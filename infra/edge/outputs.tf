output "url" {
  description = "Public address of the site"
  value       = "https://${aws_cloudfront_distribution.app.domain_name}"
}
