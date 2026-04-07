# ECS Cluster
resource "aws_ecs_cluster" "main" {
  name = local.name

  setting {
    name  = "containerInsights"
    value = "enabled"
  }

  tags = local.common_tags
}

resource "aws_ecs_cluster_capacity_providers" "main" {
  cluster_name = aws_ecs_cluster.main.name

  capacity_providers = ["FARGATE"]

  default_capacity_provider_strategy {
    capacity_provider = "FARGATE"
    weight            = 1
    base              = 1
  }
}

# Task definition
resource "aws_ecs_task_definition" "error_agent" {
  family                   = "${local.name}-task"
  network_mode             = "awsvpc"
  requires_compatibilities = ["FARGATE"]
  cpu                      = 2048 # 2 vCPU — Claude Code subprocess needs headroom
  memory                   = 4096 # 4 GB
  execution_role_arn       = aws_iam_role.ecs_execution.arn
  task_role_arn            = aws_iam_role.ecs_task.arn

  container_definitions = jsonencode([
    {
      name      = "error-agent"
      image     = "${aws_ecr_repository.error_agent.repository_url}:latest"
      essential = true

      readonlyRootFilesystem = false

      secrets = [
        { name = "ANTHROPIC_API_KEY", valueFrom = "${aws_secretsmanager_secret.error_agent.arn}:ANTHROPIC_API_KEY::" },
        { name = "LINEAR_API_KEY", valueFrom = "${aws_secretsmanager_secret.error_agent.arn}:LINEAR_API_KEY::" },
        { name = "LINEAR_TEAM_ID", valueFrom = "${aws_secretsmanager_secret.error_agent.arn}:LINEAR_TEAM_ID::" },
        { name = "LINEAR_PROJECT_ID", valueFrom = "${aws_secretsmanager_secret.error_agent.arn}:LINEAR_PROJECT_ID::" },
        { name = "GITHUB_OWNER", valueFrom = "${aws_secretsmanager_secret.error_agent.arn}:GITHUB_OWNER::" },
        { name = "GITHUB_REPO", valueFrom = "${aws_secretsmanager_secret.error_agent.arn}:GITHUB_REPO::" },
        { name = "GITHUB_TOKEN", valueFrom = "${aws_secretsmanager_secret.error_agent.arn}:GITHUB_TOKEN::" },
      ]

      logConfiguration = {
        logDriver = "awslogs"
        options = {
          "awslogs-group"         = aws_cloudwatch_log_group.error_agent.name
          "awslogs-region"        = data.aws_region.current.name
          "awslogs-stream-prefix" = "ecs"
        }
      }
    }
  ])

  tags = local.common_tags
}

# Security group — egress only, no inbound needed
resource "aws_security_group" "ecs_task" {
  name_prefix = "${local.name}-task-"
  description = "Security group for error-agent Fargate tasks"
  vpc_id      = aws_vpc.main.id

  egress {
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
    description = "HTTPS outbound (Anthropic, GitHub, Linear APIs)"
  }

  egress {
    from_port   = 22
    to_port     = 22
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
    description = "SSH outbound (git clone over SSH)"
  }

  tags = merge(local.common_tags, {
    Name = "${local.name}-task"
  })

  lifecycle {
    create_before_destroy = true
  }
}

# EventBridge rule — hourly schedule
resource "aws_cloudwatch_event_rule" "hourly" {
  name                = "${local.name}-hourly"
  description         = "Trigger error-agent every hour"
  schedule_expression = "rate(1 hour)"

  tags = local.common_tags
}

resource "aws_cloudwatch_event_target" "ecs" {
  rule     = aws_cloudwatch_event_rule.hourly.name
  arn      = aws_ecs_cluster.main.arn
  role_arn = aws_iam_role.eventbridge.arn

  ecs_target {
    task_definition_arn = aws_ecs_task_definition.error_agent.arn
    task_count          = 1
    launch_type         = "FARGATE"

    network_configuration {
      subnets          = [aws_subnet.private_a.id, aws_subnet.private_b.id]
      security_groups  = [aws_security_group.ecs_task.id]
      assign_public_ip = false
    }
  }
}
