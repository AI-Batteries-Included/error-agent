terraform {
  required_version = ">= 1.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
  }

  # Configure via backend.hcl (see backend.hcl.example)
  # terraform init -backend-config=backend.hcl
  backend "s3" {}
}

provider "aws" {
  region = "us-east-2"
}

data "aws_region" "current" {}
data "aws_caller_identity" "current" {}

locals {
  name = "error-agent"

  common_tags = {
    Project   = "error-agent"
    ManagedBy = "terraform"
  }
}
