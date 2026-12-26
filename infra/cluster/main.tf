data "aws_availability_zones" "available" {
  state = "available"

  # Only normal zones: us-west-2 also has Local Zones, which EKS can't use
  filter {
    name   = "opt-in-status"
    values = ["opt-in-not-required"]
  }
}

locals {
  azs = slice(data.aws_availability_zones.available.names, 0, 2)
}

module "vpc" {
  source  = "terraform-aws-modules/vpc/aws"
  version = "~> 6.9"

  name            = var.name
  cidr            = "10.0.0.0/16"
  azs             = local.azs
  private_subnets = ["10.0.0.0/19", "10.0.32.0/19"]
  public_subnets  = ["10.0.96.0/24", "10.0.97.0/24"]

  # One NAT gateway keeps the cost down. Production would use one per zone.
  enable_nat_gateway = true
  single_nat_gateway = true

  public_subnet_tags  = { "kubernetes.io/role/elb" = 1 }
  private_subnet_tags = { "kubernetes.io/role/internal-elb" = 1 }
}

module "eks" {
  source  = "terraform-aws-modules/eks/aws"
  version = "~> 21.31"

  name               = var.name
  kubernetes_version = var.kubernetes_version
  vpc_id             = module.vpc.vpc_id
  subnet_ids         = module.vpc.private_subnets

  # Reachable from anywhere, but every request still needs AWS credentials.
  endpoint_public_access                   = true
  enable_cluster_creator_admin_permissions = true

  # EKS already encrypts secrets with an AWS-owned key; a custom key costs extra.
  create_kms_key    = false
  encryption_config = null

  cloudwatch_log_group_retention_in_days = 7

  addons = {
    vpc-cni = {
      before_compute       = true
      configuration_values = jsonencode({ enableNetworkPolicy = "true" })
    }
    eks-pod-identity-agent = { before_compute = true }
    kube-proxy             = {}
    coredns                = {}
    metrics-server         = {}
    aws-ebs-csi-driver = {
      pod_identity_association = [{
        role_arn        = module.ebs_csi_identity.iam_role_arn
        service_account = "ebs-csi-controller-sa"
      }]
    }
  }

  # Lets Incident Helper read alerts through the Kubernetes API (kubectl get --raw)
  node_security_group_additional_rules = {
    ingress_cluster_alertmanager = {
      description                   = "Cluster API to Alertmanager"
      from_port                     = 9093
      to_port                       = 9093
      source_cluster_security_group = true
    }
  }

  eks_managed_node_groups = {
    default = {
      # The only 8 GB type the AWS Free plan allows. Spot would be cheaper, but AWS can take it back.
      capacity_type  = "ON_DEMAND"
      instance_types = ["m7i-flex.large"]
      min_size       = 2
      desired_size   = 2
      max_size       = 3
    }
  }
}

module "ebs_csi_identity" {
  source  = "terraform-aws-modules/eks-pod-identity/aws"
  version = "~> 2.12"

  name                      = "${var.name}-ebs-csi"
  attach_aws_ebs_csi_policy = true
}

module "lb_controller_identity" {
  source  = "terraform-aws-modules/eks-pod-identity/aws"
  version = "~> 2.12"

  name                            = "${var.name}-lb-controller"
  attach_aws_lb_controller_policy = true

  associations = {
    main = {
      cluster_name    = module.eks.cluster_name
      namespace       = "kube-system"
      service_account = "aws-load-balancer-controller"
    }
  }
}
