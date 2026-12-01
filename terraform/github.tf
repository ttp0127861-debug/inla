# GitHub: public repo + protected main (fully IaC)

resource "github_repository" "inla" {
  name        = "inla"
  description = "Infrastructure as Code cho dự án INLA"
  visibility  = "public"
  has_issues  = true
  auto_init   = true
}

resource "github_repository_topics" "inla" {
  repository = github_repository.inla.name
  topics     = var.github_repository_topics
}

resource "github_repository_collaborator" "teammate_1" {
  repository = github_repository.inla.name
  username   = "laipt"
  permission = "push" # Các mức quyền: pull, push, maintain, admin
}