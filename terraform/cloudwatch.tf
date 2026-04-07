resource "aws_cloudwatch_log_group" "error_agent" {
  name              = "/ecs/${local.name}"
  retention_in_days = 14

  tags = local.common_tags
}
