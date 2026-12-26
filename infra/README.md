# TrendWear on AWS EKS

A low-cost learning setup in Oregon (`us-west-2`). It costs roughly **$0.40 per hour ($9-10 per day)** while it runs, so follow [Stop](#stop) when you finish.

- **Terraform** creates the AWS services. You run it yourself.
- **Ansible** installs and configures everything inside EKS.
- **GitHub Actions** tests, scans and publishes the app.
- **Argo CD** deploys it.

## How a change reaches production

| Step | What does it |
|---|---|
| Feature branch, pull request, review, merge | GitHub |
| Order of the steps below | `.github/workflows/pipeline.yml` |
| Build and unit tests | `test.yml`, tests in `backend/test` |
| SonarQube scan | `sonarqube.yml`, once turned on (below) |
| OWASP and Trivy scans | `security-scan.yml`; Trivy always runs, OWASP once turned on (below) |
| Docker build, push to ECR | `docker-build.yml`; pushes on `main` only, using a short-lived AWS login |
| Helm and Argo CD | `deploy.yml` updates the image tag in `deploy/trendwear/values-eks.yaml`; Argo CD applies it |
| Rolling / canary | Frontend: rolling update. Backend: 10%, then 50%, then 100% of traffic |
| Service, Ingress, ALB | `deploy/trendwear/templates/ingress.yaml` and the AWS Load Balancer Controller |
| Smoke test and rollback | `templates/analysis.yaml`: if the new version fails, traffic returns to the old one |
| Prometheus and Grafana | Metrics, a TrendWear dashboard and alert rules |
| CloudWatch and alerts | `edge/alarms.tf` emails you about errors and slow responses |
| HTTPS | CloudFront, because logins need it and an ALB address can't provide it |

## One-time setup

Ansible doesn't run on Windows, so use two terminals, both in the project folder:

- **PowerShell** for `terraform`, `gh` and `kubectl`
- **Ubuntu (WSL)** for Ansible

In Ubuntu, with the `aws` command already signed in:

```bash
cd "/mnt/c/Desktop/python devops/Trend_Wear"
sudo apt update && sudo apt install -y python3-venv
python3 -m venv ~/trendwear-ansible
source ~/trendwear-ansible/bin/activate
pip install -r infra/ansible/requirements.txt
ansible-galaxy collection install -r infra/ansible/requirements.yml
curl -fsSL https://get.helm.sh/helm-v4.3.3-linux-amd64.tar.gz | tar xz -C /tmp
sudo install /tmp/linux-amd64/helm /usr/local/bin/helm
```

In each new Ubuntu terminal, run the `cd` and `source` lines again.

You also need a filled-in `.env` in the project folder.

## Start

**1. PowerShell: create the network, EKS and ECR** (about 15 minutes). Terraform shows its plan and waits for you to type `yes`.

```powershell
$env:TF_VAR_alert_email = "you@example.com"
terraform "-chdir=infra/cluster" init
terraform "-chdir=infra/cluster" apply
```

**2. PowerShell: let GitHub push images, and publish the first ones.** This code must already be on `main`.

```powershell
gh variable set AWS_ROLE_ARN --repo onkarghugare08/trendwear-aiops --body (terraform "-chdir=infra/cluster" output -raw github_role_arn)
gh workflow run pipeline.yml --repo onkarghugare08/trendwear-aiops --ref main
gh run watch --repo onkarghugare08/trendwear-aiops
```

**3. Ubuntu: configure EKS**, once the pipeline has finished.

```bash
ansible-playbook infra/ansible/install.yml
```

**4. PowerShell: create the HTTPS address and alarms** (about 5 minutes). AWS emails you a link to confirm alerts.

```powershell
terraform "-chdir=infra/edge" init
terraform "-chdir=infra/edge" apply
```

**5. Ubuntu: tell the app its address, then test it.** Use the `url` that step 4 printed.

```bash
ansible-playbook infra/ansible/install.yml --tags settings
./infra/smoke-test.sh https://xxxx.cloudfront.net
```

To create an admin, sign up on the site, then in PowerShell:

```powershell
$env:KUBECONFIG = "$PWD\infra\.kubeconfig"
$pod = kubectl -n trendwear get pod -l app=backend -o name | Select-Object -First 1
kubectl -n trendwear exec $pod -- node scripts/make-admin.js you@example.com
```

## Automatic incident reports

Argo CD installs the alert rules and a read-only account with the app. In PowerShell:

```powershell
.\aiops\incident.ps1 ingest -Kubernetes     # once
.\aiops\incident.ps1 watch                  # keep this running
.\aiops\drill-k8s.ps1 mongo                 # in a second terminal; the shop is down for about 6 minutes
```

## Stop

This deletes everything, **including all shop data**. Keep this order: Kubernetes created the load balancer and disks, so Terraform would leave them behind and they would keep costing money.

```powershell
# 1. PowerShell
gh variable delete AWS_ROLE_ARN --repo onkarghugare08/trendwear-aiops
terraform "-chdir=infra/edge" destroy
```

```bash
# 2. Ubuntu
ansible-playbook infra/ansible/uninstall.yml
```

```powershell
# 3. PowerShell
terraform "-chdir=infra/cluster" destroy
```

Terraform's state is stored only in this folder. Don't delete `*.tfstate` while the cluster exists.

## Look inside

In PowerShell, run `$env:KUBECONFIG = "$PWD\infra\.kubeconfig"` first.

| Tool | Command | Open |
|---|---|---|
| Argo CD | `kubectl -n argocd port-forward svc/argocd-server 8081:80` | http://localhost:8081 |
| Grafana | `kubectl -n monitoring port-forward svc/kube-prometheus-stack-grafana 3000:80` | http://localhost:3000 |
| Canary progress | `kubectl -n argo-rollouts port-forward svc/argo-rollouts-dashboard 3100:3100` | http://localhost:3100/rollouts |

Argo CD and Grafana use the login `admin`. To print each password, in PowerShell:

```powershell
function Show-Secret($ns, $name) { [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String((kubectl -n $ns get secret $name -o jsonpath='{.data.password}'))) }
Show-Secret argocd argocd-initial-admin-secret
Show-Secret monitoring grafana-admin
```

## Turn on the optional scans

- **SonarQube:** import the repository at [sonarcloud.io](https://sonarcloud.io), turn off its automatic analysis, and check the names in `sonar-project.properties`. In GitHub, add the secret `SONAR_TOKEN` and the variable `SONAR_ENABLED` = `true`.
- **OWASP Dependency-Check:** request a free [NVD API key](https://nvd.nist.gov/developers/request-an-api-key). Add the secret `NVD_API_KEY` and the variable `OWASP_ENABLED` = `true`.

## What real production would change

- Three zones with a NAT gateway each.
- A managed database with backups. Here, MongoDB and Redis are single copies without backups.
- Secrets in AWS Secrets Manager, and Terraform state in S3.
- Your own domain, with HTTPS between CloudFront and the load balancer too.
- The choices listed in `.trivyignore`.
