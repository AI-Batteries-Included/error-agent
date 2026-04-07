output "ecr_repository_url" {
  description = "ECR repository URL for error-agent Docker image"
  value       = aws_ecr_repository.error_agent.repository_url
}

output "ecs_cluster_name" {
  description = "ECS cluster name"
  value       = aws_ecs_cluster.main.name
}

output "task_definition_arn" {
  description = "ARN of the error-agent task definition"
  value       = aws_ecs_task_definition.error_agent.arn
}

output "vpc_id" {
  description = "VPC ID"
  value       = aws_vpc.main.id
}

output "cloudwatch_log_group" {
  description = "CloudWatch log group for error-agent"
  value       = aws_cloudwatch_log_group.error_agent.name
}
