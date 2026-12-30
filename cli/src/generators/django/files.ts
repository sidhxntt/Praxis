/**
 * The Python the Django resource generator writes: one Django app per feature
 * under modules/<feature>/ (spec 5.3), with the transport (views.py, urls.py),
 * service, repository, serializers, model, migration, errors, public entry and
 * tests. The text is close to what ruff format makes of it; the generator runs
 * the project's formatter on these files afterwards.
 */
import { FieldSpec } from "../fields";
import { ResourceNames, snakeCase } from "../names";

export interface DjangoRef {
  /** users -> the project's user model; otherwise a generated resource's app. */
  kind: "user" | "resource";
  /** For a resource: its app label, the feature's folder (mostly the same) and model class. */
  app?: string;
  folder?: string;
  model?: string;
  /** The rows of the target have a number as their key, not a UUID. */
  counts?: boolean;
  /** The latest migration of the target app ("0001_initial"), for the dependency. */
  migration?: string;
  /** The Django field name (owner for ownerId) and its related_name on the target. */
  field: string;
  relatedName: string;
  /** Required values the integration test can create a target row with (resource refs). */
  fixture?: Array<[string, string]> | null;
}

export interface DjangoField extends FieldSpec {
  /** The model field name (snake_case; the FK's name without _id for refs). */
  attribute: string;
  ref?: DjangoRef;
}

export interface DjangoModel {
  names: ResourceNames;
  fields: DjangoField[];
  /** The table and index names. */
  table: string;
  index: string;
}

export const GENERATED_MARKER = "# Written by praxiflow add resource";

const MODEL_FIELD: Readonly<Record<string, (field: DjangoField) => string>> = {
  string: () => "models.CharField(max_length=255{null})",
  text: () => "models.TextField({null0})",
  int: () => "models.IntegerField({null0})",
  float: () => "models.FloatField({null0})",
  boolean: () => "models.BooleanField({null0})",
  datetime: () => "models.DateTimeField({null0})",
  uuid: () => "models.UUIDField({null0})",
};

function modelField(field: DjangoField): string {
  if (field.ref) {
    const target = field.ref.kind === "user" ? "settings.AUTH_USER_MODEL" : `"${field.ref.app}.${field.ref.model}"`;
    const nullable = field.optional ? ", null=True" : "";
    const onDelete = field.optional ? "models.SET_NULL" : "models.PROTECT";
    return `models.ForeignKey(${target}, on_delete=${onDelete}, related_name="${field.ref.relatedName}"${nullable})`;
  }
  return MODEL_FIELD[field.type](field)
    .replace("{null}", field.optional ? ", null=True" : "")
    .replace("{null0}", field.optional ? "null=True" : "");
}

function migrationField(field: DjangoField): string {
  if (field.ref) {
    const to = field.ref.kind === "user" ? "settings.AUTH_USER_MODEL" : `"${field.ref.app}.${field.ref.model!.toLowerCase()}"`;
    const onDelete = field.optional ? "django.db.models.deletion.SET_NULL" : "django.db.models.deletion.PROTECT";
    return `models.ForeignKey(${field.optional ? "null=True, " : ""}on_delete=${onDelete}, related_name="${field.ref.relatedName}", to=${to})`;
  }
  return modelField(field);
}

export function renderModel(model: DjangoModel): string {
  const { names } = model;
  const user = model.fields.some((field) => field.ref?.kind === "user");
  return [
    `"""The ${names.labelPlural} table. ${GENERATED_MARKER.slice(2)} ${names.feature}."""`,
    "",
    "import uuid",
    "",
    ...(user ? ["from django.conf import settings"] : []),
    "from django.db import models",
    "",
    "",
    `class ${names.model}(models.Model):`,
    "    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)",
    ...model.fields.map((field) => `    ${field.attribute} = ${modelField(field)}`),
    "    created_at = models.DateTimeField(auto_now_add=True)",
    "    updated_at = models.DateTimeField(auto_now=True)",
    "",
    "    class Meta:",
    `        db_table = "${model.table}"`,
    '        ordering = ["-created_at", "-id"]',
    `        indexes = [models.Index(fields=["created_at", "id"], name="${model.index}")]`,
    "",
    "    def __str__(self) -> str:",
    "        return str(self.id)",
    "",
  ].join("\n");
}

export function renderMigration(model: DjangoModel, generator: string): string {
  const { names } = model;
  const refs = model.fields.filter((field) => field.ref);
  const user = refs.some((field) => field.ref!.kind === "user");
  const dependencies = [
    ...(user ? ["        migrations.swappable_dependency(settings.AUTH_USER_MODEL),"] : []),
    ...[...new Set(refs.filter((field) => field.ref!.kind === "resource").map((field) => `        ("${field.ref!.app}", "${field.ref!.migration}"),`))].sort(),
  ];
  const plain = model.fields.filter((field) => !field.ref);
  return [
    `# ${generator}: the ${names.labelPlural} table (modules/${names.feature}/models.py).`,
    "",
    "import uuid",
    "",
    ...(refs.length ? ["import django.db.models.deletion"] : []),
    ...(user ? ["from django.conf import settings"] : []),
    "from django.db import migrations, models",
    "",
    "",
    "class Migration(migrations.Migration):",
    "    initial = True",
    "",
    dependencies.length ? `    dependencies = [\n${dependencies.join("\n")}\n    ]` : "    dependencies: list[tuple[str, str]] = []",
    "",
    "    operations = [",
    "        migrations.CreateModel(",
    `            name="${names.model}",`,
    "            fields=[",
    '                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),',
    ...plain.map((field) => `                ("${field.attribute}", ${migrationField(field)}),`),
    '                ("created_at", models.DateTimeField(auto_now_add=True)),',
    '                ("updated_at", models.DateTimeField(auto_now=True)),',
    ...refs.map((field) => `                ("${field.attribute}", ${migrationField(field)}),`),
    "            ],",
    "            options={",
    `                "db_table": "${model.table}",`,
    '                "ordering": ["-created_at", "-id"],',
    `                "indexes": [models.Index(fields=["created_at", "id"], name="${model.index}")],`,
    "            },",
    "        ),",
    "    ]",
    "",
  ].join("\n");
}

const SERIALIZER_FIELD: Readonly<Record<string, string>> = {
  string: "serializers.CharField(max_length=255{options})",
  text: "serializers.CharField(max_length=10000, trim_whitespace=False{options})",
  int: "serializers.IntegerField(min_value=-2147483648, max_value=2147483647{options})",
  float: "serializers.FloatField({options0})",
  boolean: "serializers.BooleanField({options0})",
  datetime: "serializers.DateTimeField({options0})",
  uuid: "serializers.UUIDField({options0})",
};

function serializerField(field: DjangoField, mode: "output" | "create" | "update"): string {
  const options: string[] = [];
  const column = field.ref ? `${field.ref.field}_id` : field.attribute;
  if (column !== field.name) options.push(`source="${column}"`);
  if (mode === "update") options.push("required=False");
  if (field.optional) {
    if (mode === "create") options.push("required=False");
    options.push("allow_null=True");
  }
  if (field.ref) {
    const base = field.ref.kind === "user" || field.ref.counts ? "serializers.IntegerField(min_value=1{options})" : "serializers.UUIDField({options0})";
    return fill(base, options);
  }
  return fill(SERIALIZER_FIELD[field.type], options);
}

/**
 * Attributes DRF's Field and Serializer classes declare: a serializer field with one of these
 * names works at run time (the metaclass collects it), but the stubs type it as the attribute.
 */
const SERIALIZER_ATTRIBUTES = new Set([
  "label", "help_text", "source", "required", "read_only", "write_only", "default", "initial", "style", "allow_null",
  "validators", "error_messages", "parent", "field_name", "partial", "instance", "data", "errors", "validated_data", "context", "root",
]);

function serializerLine(field: DjangoField, mode: "output" | "create" | "update"): string {
  const line = `    ${field.name} = ${serializerField(field, mode)}`;
  return SERIALIZER_ATTRIBUTES.has(field.name) ? `${line}  # type: ignore[assignment]` : line;
}

function fill(template: string, options: string[]): string {
  return template.replace("{options}", options.map((option) => `, ${option}`).join("")).replace("{options0}", options.join(", "));
}

export function renderSerializers(model: DjangoModel): string {
  const { names } = model;
  const block = (name: string, doc: string, mode: "output" | "create" | "update") => [
    "",
    "",
    `class ${name}(serializers.Serializer[Any]):`,
    `    """${doc}"""`,
    "",
    ...(mode === "output" ? ["    id = serializers.UUIDField(read_only=True)"] : []),
    ...model.fields.map((field) => serializerLine(field, mode)),
    ...(mode === "output"
      ? ['    createdAt = serializers.DateTimeField(source="created_at", read_only=True)', '    updatedAt = serializers.DateTimeField(source="updated_at", read_only=True)']
      : []),
    ...(model.fields.length === 0 && mode !== "output" ? ["    pass"] : []),
  ];
  return [
    `"""Request and response shapes of ${names.labelPlural}; they feed openapi/openapi.yaml (pdm run schema)."""`,
    "",
    "from typing import Any",
    "",
    "from rest_framework import serializers",
    ...block(names.model, `A ${names.label}.`, "output"),
    ...block(`${names.model}Create`, `The fields to create a ${names.label} with.`, "create"),
    ...block(`${names.model}Update`, `The fields to change; every field is optional.`, "update"),
    "",
    "",
    `class ${names.model}Page(serializers.Serializer[Any]):`,
    `    """One page of ${names.labelPlural}, newest first; pass nextCursor back as ?cursor= for the next."""`,
    "",
    `    items = ${names.model}(many=True)`,
    "    nextCursor = serializers.CharField(allow_null=True)",
    "",
    "",
    "# @praxis:schemas",
    "",
  ].join("\n");
}

export function renderErrors(model: DjangoModel): string {
  const { names } = model;
  return [
    `"""The errors ${names.labelPlural} raise; the error handler turns each into the error envelope."""`,
    "",
    "from core.http.errors import ConflictError, NotFoundError, ValidationError",
    "",
    "",
    `class ${names.model}NotFoundError(NotFoundError):`,
    `    code = "${names.singularSnake}_not_found"`,
    `    message = "The ${names.label} does not exist."`,
    "",
    "",
    `class ${names.model}InUseError(ConflictError):`,
    `    code = "${names.singularSnake}_in_use"`,
    `    message = "The ${names.label} is still referenced and cannot be deleted."`,
    "",
    "",
    "class ReferenceNotFoundError(ValidationError):",
    '    code = "reference_not_found"',
    '    message = "A referenced row does not exist."',
    "",
  ].join("\n");
}

export function renderRepositories(model: DjangoModel): string {
  const { names } = model;
  const Model = names.model;
  return [
    `"""Data access for ${names.labelPlural}: the only module that queries the ${model.table} table."""`,
    "",
    "import uuid",
    "from datetime import datetime",
    "from typing import Any, Literal",
    "",
    "from django.db import IntegrityError, transaction",
    "from django.db.models import ProtectedError, Q",
    "",
    `from .models import ${Model}`,
    "",
    '#: Why a write did not happen: no such row, a reference to a missing row, or rows that reference it.',
    'Refusal = Literal["not_found", "missing_reference", "referenced"]',
    "",
    "",
    `def list_page(limit: int, after: tuple[datetime, uuid.UUID] | None) -> list[${Model}]:`,
    '    """Up to limit + 1 rows, newest first, after the (created_at, id) of the previous page\'s last row."""',
    `    rows = ${Model}.objects.order_by("-created_at", "-id")`,
    "    if after is not None:",
    "        created_at, row_id = after",
    "        rows = rows.filter(Q(created_at__lt=created_at) | Q(created_at=created_at, id__lt=row_id))",
    "    return list(rows[: limit + 1])",
    "",
    "",
    `def get(row_id: uuid.UUID) -> ${Model} | None:`,
    `    return ${Model}.objects.filter(pk=row_id).first()`,
    "",
    "",
    `def create(data: dict[str, Any]) -> ${Model} | Refusal:`,
    "    try:",
    "        with transaction.atomic():",
    `            return ${Model}.objects.create(**data)`,
    "    except IntegrityError:",
    '        return "missing_reference"',
    "",
    "",
    `def update(row_id: uuid.UUID, data: dict[str, Any]) -> ${Model} | Refusal:`,
    "    row = get(row_id)",
    "    if row is None:",
    '        return "not_found"',
    "    for name, value in data.items():",
    "        setattr(row, name, value)",
    "    try:",
    "        with transaction.atomic():",
    "            row.save()",
    "    except IntegrityError:",
    '        return "missing_reference"',
    "    return row",
    "",
    "",
    "def delete(row_id: uuid.UUID) -> Refusal | None:",
    "    try:",
    `        deleted, _ = ${Model}.objects.filter(pk=row_id).delete()`,
    "    except ProtectedError:",
    '        return "referenced"',
    '    return None if deleted else "not_found"',
    "",
  ].join("\n");
}

export function renderServices(model: DjangoModel): string {
  const { names } = model;
  const Model = names.model;
  const plural = snakeCase(names.feature);
  const singularName = names.singularSnake;
  return [
    `"""The business rules of ${names.labelPlural}. Views call these; these call the repository."""`,
    "",
    "import uuid",
    "from typing import Any",
    "",
    "from django.utils.dateparse import parse_datetime",
    "",
    "from core.http.errors import ValidationError",
    "from core.http.pagination import INVALID_CURSOR, Page, PageRequest, to_page",
    "",
    "from . import repositories",
    `from .errors import ${[`${Model}InUseError`, `${Model}NotFoundError`, "ReferenceNotFoundError"].sort().join(", ")}`,
    `from .models import ${Model}`,
    "",
    "",
    `def list_${plural}(request: PageRequest) -> Page[${Model}]:`,
    "    after = None",
    "    if request.cursor is not None:",
    '        created_at = parse_datetime(request.cursor["createdAt"])',
    "        try:",
    '            row_id = uuid.UUID(request.cursor["id"])',
    "        except ValueError:",
    "            created_at = None",
    "        if created_at is None:",
    '            raise ValidationError(details={"cursor": [INVALID_CURSOR]})',
    "        after = (created_at, row_id)",
    "    rows = repositories.list_page(request.limit, after)",
    '    return to_page(rows, request.limit, lambda row: {"createdAt": row.created_at.isoformat(), "id": str(row.id)})',
    "",
    "",
    `def get_${singularName}(row_id: uuid.UUID) -> ${Model}:`,
    "    row = repositories.get(row_id)",
    "    if row is None:",
    `        raise ${Model}NotFoundError()`,
    "    return row",
    "",
    "",
    `def create_${singularName}(data: dict[str, Any]) -> ${Model}:`,
    "    row = repositories.create(data)",
    "    if isinstance(row, str):",
    "        raise ReferenceNotFoundError()",
    "    return row",
    "",
    "",
    `def update_${singularName}(row_id: uuid.UUID, data: dict[str, Any]) -> ${Model}:`,
    "    row = repositories.update(row_id, data)",
    '    if row == "not_found":',
    `        raise ${Model}NotFoundError()`,
    "    if isinstance(row, str):",
    "        raise ReferenceNotFoundError()",
    "    return row",
    "",
    "",
    `def delete_${singularName}(row_id: uuid.UUID) -> None:`,
    "    refusal = repositories.delete(row_id)",
    '    if refusal == "not_found":',
    `        raise ${Model}NotFoundError()`,
    '    if refusal == "referenced":',
    `        raise ${Model}InUseError()`,
    "",
    "",
    "# @praxis:service",
    "",
  ].join("\n");
}

/** The list view's class. A name with no separate plural (feedback) would give both views one. */
function collectionView(names: DjangoModel["names"]): string {
  return names.pluralPascal === names.model ? `${names.model}ListView` : `${names.pluralPascal}View`;
}

export function renderViews(model: DjangoModel): string {
  const { names } = model;
  const Model = names.model;
  const plural = snakeCase(names.feature);
  const singularName = names.singularSnake;
  const tag = names.segment;
  return [
    `"""Transport only: parse and validate with the serializers, call the service, map the result."""`,
    "",
    "from uuid import UUID",
    "",
    "from drf_spectacular.utils import OpenApiParameter, extend_schema",
    "from rest_framework import status",
    "from rest_framework.request import Request",
    "from rest_framework.response import Response",
    "from rest_framework.views import APIView",
    "",
    "from core.http.pagination import MAX_PAGE_SIZE, parse_page_request",
    "",
    "from . import serializers, services",
    "",
    "PAGE_PARAMETERS = [",
    '    OpenApiParameter("limit", int, description=f"Page size, 1 to {MAX_PAGE_SIZE} (default 20)."),',
    '    OpenApiParameter("cursor", str, description="The nextCursor of the previous page."),',
    "]",
    "",
    "",
    `class ${collectionView(names)}(APIView):`,
    `    @extend_schema(operation_id="list${names.pluralPascal}", tags=["${tag}"], parameters=PAGE_PARAMETERS, responses={200: serializers.${Model}Page})`,
    "    def get(self, request: Request) -> Response:",
    `        page = services.list_${plural}(parse_page_request(request.query_params))`,
    `        return Response(serializers.${Model}Page({"items": page.items, "nextCursor": page.next_cursor}).data)`,
    "",
    "    @extend_schema(",
    `        operation_id="create${Model}", tags=["${tag}"], request=serializers.${Model}Create, responses={201: serializers.${Model}}`,
    "    )",
    "    def post(self, request: Request) -> Response:",
    `        body = serializers.${Model}Create(data=request.data)`,
    "        body.is_valid(raise_exception=True)",
    `        row = services.create_${singularName}(dict(body.validated_data))`,
    `        return Response(serializers.${Model}(row).data, status=status.HTTP_201_CREATED)`,
    "",
    "",
    `class ${Model}View(APIView):`,
    `    @extend_schema(operation_id="get${Model}", tags=["${tag}"], responses={200: serializers.${Model}})`,
    "    def get(self, request: Request, id: UUID) -> Response:",
    `        return Response(serializers.${Model}(services.get_${singularName}(id)).data)`,
    "",
    "    @extend_schema(",
    `        operation_id="update${Model}", tags=["${tag}"], request=serializers.${Model}Update, responses={200: serializers.${Model}}`,
    "    )",
    "    def patch(self, request: Request, id: UUID) -> Response:",
    `        body = serializers.${Model}Update(data=request.data, partial=True)`,
    "        body.is_valid(raise_exception=True)",
    `        return Response(serializers.${Model}(services.update_${singularName}(id, dict(body.validated_data))).data)`,
    "",
    `    @extend_schema(operation_id="delete${Model}", tags=["${tag}"], responses={204: None})`,
    "    def delete(self, request: Request, id: UUID) -> Response:",
    `        services.delete_${singularName}(id)`,
    "        return Response(status=status.HTTP_204_NO_CONTENT)",
    "",
    "",
    "# @praxis:endpoints",
    "",
  ].join("\n");
}

export function renderUrls(model: DjangoModel): string {
  const { names } = model;
  return [
    `"""The ${names.labelPlural} routes, full paths under /api/v1 with no trailing slash (config/urls.py includes this)."""`,
    "",
    "from django.urls import path",
    "",
    "from . import views",
    "",
    "urlpatterns = [",
    "    # Fixed paths (praxiflow add endpoint) come first, so they are matched before <id>.",
    "    # @praxis:routes",
    `    path("api/v1/${names.segment}", views.${collectionView(names)}.as_view(), name="${names.segment}"),`,
    `    path("api/v1/${names.segment}/<uuid:id>", views.${names.model}View.as_view(), name="${names.segment}-item"),`,
    "]",
    "",
  ].join("\n");
}

export function renderInit(model: DjangoModel): string {
  const title = model.names.labelPlural.charAt(0).toUpperCase() + model.names.labelPlural.slice(1);
  return `"""${title}: a resource module (praxiflow add resource ${model.names.feature}).\n\nOther modules use this feature only through this package and api.py.\n"""\n`;
}

export function renderApps(model: DjangoModel): string {
  const { names } = model;
  return [
    "from django.apps import AppConfig",
    "",
    "",
    `class ${names.pluralPascal}Config(AppConfig):`,
    `    name = "modules.${names.feature}"`,
    `    label = "${names.feature}"`,
    "",
  ].join("\n");
}

export function renderApi(model: DjangoModel): string {
  const { names } = model;
  return [
    `"""What other modules may use from ${names.labelPlural}: read one by id."""`,
    "",
    `from .services import get_${names.singularSnake}`,
    "",
    `__all__ = ["get_${names.singularSnake}"]`,
    "",
  ].join("\n");
}

function sampleValue(field: DjangoField, variables: Record<string, string>): string {
  // A row this test cannot make: it is skipped until someone fills it in.
  if (field.ref) return variables[field.name] ?? "None";
  switch (field.type) {
    case "string":
      return '"fixture title"';
    case "text":
      return '"fixture text"';
    case "int":
      return "1";
    case "float":
      return "1.5";
    case "boolean":
      return "True";
    case "datetime":
      return '"2026-01-01T00:00:00Z"';
    case "uuid":
      return '"00000000-0000-0000-0000-000000000001"';
    default:
      return "None";
  }
}

export function renderUnitTest(model: DjangoModel): string {
  const { names } = model;
  const required = model.fields.filter((field) => !field.optional);
  return [
    `"""${names.labelPlural}: what needs no database (validation and routing)."""`,
    "",
    "import pytest",
    "from django.urls import Resolver404, resolve",
    "",
    `from modules.${names.feature}.serializers import ${names.model}Create, ${names.model}Update`,
    "",
    "",
    "def test_create_requires_the_required_fields() -> None:",
    `    body = ${names.model}Create(data={})`,
    required.length ? "    assert not body.is_valid()" : "    assert body.is_valid()",
    ...(required.length ? [`    assert sorted(body.errors) == ${JSON.stringify(required.map((field) => field.name).sort()).replace(/"/g, '"')}`] : []),
    "",
    "",
    "def test_update_accepts_a_partial_body() -> None:",
    `    assert ${names.model}Update(data={}, partial=True).is_valid()`,
    "",
    "",
    "def test_ids_are_uuids() -> None:",
    `    assert resolve("/api/v1/${names.segment}/00000000-0000-0000-0000-000000000001").url_name == "${names.segment}-item"`,
    "    with pytest.raises(Resolver404):",
    `        resolve("/api/v1/${names.segment}/not-a-uuid")`,
    "",
  ].join("\n");
}

/** `ownUsers`: the project has a user model of its own, which may sign in with something else than a user name. */
export function renderIntegrationTest(model: DjangoModel, ownUsers = false): string {
  const { names } = model;
  const url = `/api/v1/${names.segment}`;
  const variables: Record<string, string> = {};
  const setup: string[] = [];
  const refImports = new Set<string>();
  let fixturesKnown = true;
  for (const field of model.fields.filter((item) => item.ref && !item.optional)) {
    const ref = field.ref!;
    const variable = `${field.attribute}_id`;
    if (ref.kind === "user") {
      variables[field.name] = "user.pk";
      continue;
    }
    if (!ref.fixture) {
      fixturesKnown = false;
      continue;
    }
    refImports.add(`from modules.${ref.folder ?? ref.app}.models import ${ref.model}`);
    setup.push(`    ${variable} = str(${ref.model}.objects.create(${ref.fixture.map(([name, value]) => `${name}=${value}`).join(", ")}).pk)`);
    variables[field.name] = variable;
  }
  for (const field of model.fields.filter((item) => item.ref && item.optional)) variables[field.name] = "None";
  const body = model.fields.filter((field) => !field.optional || field.ref).map((field) => `"${field.name}": ${sampleValue(field, variables)}`);
  const skip = fixturesKnown ? [] : [`@pytest.mark.skip(reason="a referenced resource has fields this test cannot fill; create its row in the test by hand")`];
  return [
    `"""${names.labelPlural} against PostgreSQL: create, read, page, update and delete through the API."""`,
    "",
    "from typing import Any",
    "",
    "import pytest",
    "from django.contrib.auth import get_user_model",
    "from rest_framework.test import APIClient",
    "",
    ...[...refImports].sort(),
    ...(refImports.size ? [""] : []),
    "pytestmark = [pytest.mark.integration, pytest.mark.django_db]",
    "",
    "",
    "@pytest.fixture",
    "def user() -> Any:",
    ...(ownUsers
      ? ["    users: Any = get_user_model()", '    return users.objects.create_user(**{users.USERNAME_FIELD: "resource-test@example.com"}, password="correct-horse-battery")']
      : ['    return get_user_model().objects.create_user(username="resource-test@example.com", password="correct-horse-battery")']),
    "",
    "",
    "@pytest.fixture",
    "def api(user: Any) -> APIClient:",
    "    # Signed in, whatever the project's default permission is (fine-grained-auth requires a user).",
    "    client = APIClient()",
    "    client.force_authenticate(user)",
    "    return client",
    "",
    "",
    ...skip,
    "def test_create_read_page_update_delete(api: APIClient, user: Any) -> None:",
    ...setup,
    // mypy cannot infer the type of an empty dict.
    body.length ? `    body = {${body.join(", ")}}` : "    body: dict[str, Any] = {}",
    `    first = api.post("${url}", body, format="json")`,
    "    assert first.status_code == 201, first.content",
    `    second = api.post("${url}", body, format="json")`,
    "    assert second.status_code == 201, second.content",
    '    row_id = first.json()["id"]',
    `    assert api.get(f"${url}/{row_id}").json()["id"] == row_id`,
    `    page = api.get("${url}", {"limit": 1}).json()`,
    '    assert [item["id"] for item in page["items"]] == [second.json()["id"]]',
    `    rest = api.get("${url}", {"limit": 1, "cursor": page["nextCursor"]}).json()`,
    '    assert [item["id"] for item in rest["items"]] == [row_id]',
    `    assert api.patch(f"${url}/{row_id}", {}, format="json").status_code == 200`,
    `    assert api.delete(f"${url}/{row_id}").status_code == 204`,
    `    missing = api.get(f"${url}/{row_id}")`,
    "    assert missing.status_code == 404",
    `    assert missing.json()["error"]["code"] == "${names.singularSnake}_not_found"`,
    "",
    "",
    "def test_invalid_bodies_and_cursors_are_422(api: APIClient) -> None:",
    ...(model.fields.some((field) => !field.optional)
      ? [`    invalid = api.post("${url}", {}, format="json")`, "    assert invalid.status_code == 422", '    assert invalid.json()["error"]["code"] == "validation_failed"']
      : []),
    `    bad = api.get("${url}", {"cursor": "not-a-cursor"})`,
    "    assert bad.status_code == 422",
    '    assert bad.json()["error"]["code"] == "validation_failed"',
    "",
  ].join("\n");
}

/** A field's model attribute: snake_case of the API name, without _id for refs. */
export function attributeName(field: FieldSpec): string {
  return field.type === "ref" ? snakeCase(field.name.replace(/Id$/, "")) : snakeCase(field.name);
}
