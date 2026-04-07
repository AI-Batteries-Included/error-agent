# Single JSON secret containing all error-agent credentials.
# Populate manually in the AWS console after initial apply:
# {
#   "ANTHROPIC_API_KEY": "sk-ant-...",
#   "LINEAR_API_KEY": "lin_api_...",
#   "LINEAR_TEAM_ID": "...",
#   "LINEAR_PROJECT_ID": "...",
#   "GITHUB_OWNER": "...",
#   "GITHUB_REPO": "...",
#   "GITHUB_TOKEN": "ghp_..."
# }

resource "aws_secretsmanager_secret" "error_agent" {
  name        = "error-agent"
  description = "All credentials and config for error-agent"

  tags = local.common_tags
}
