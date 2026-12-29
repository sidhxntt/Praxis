# Search: Elasticsearch runs in the cluster (k8s/base/elasticsearch.yaml) and keeps its index on an
# Azure disk, which AKS creates by itself, so Terraform has nothing to add. To use a hosted
# Elasticsearch instead, set ELASTICSEARCH_URL and delete k8s/base/elasticsearch.yaml.
