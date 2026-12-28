import { baseType, createBinding, createType, GoField, GoResource, goSample, jsonSample, placeholder, rowType, selectExpression, sqlType } from "./model";

/**
 * The Go files of a resource module, rendered from the model. The output is
 * gofmt-clean (tabs, no alignment that depends on other fields' names, which
 * is why struct fields carry their tags one per line and gofmt-aligned blocks
 * are written already aligned) and deterministic.
 */

const header = (pkg: string) => `package ${pkg}\n`;

/** Aligns "name type tag" rows the way gofmt does: each column padded to the widest. */
export function alignRows(rows: string[][], indent = "\t"): string[] {
  const widths: number[] = [];
  for (const row of rows) row.forEach((cell, index) => { if (index < row.length - 1) widths[index] = Math.max(widths[index] ?? 0, cell.length); });
  return rows.map((row) => indent + row.map((cell, index) => (index < row.length - 1 ? cell.padEnd(widths[index]) : cell)).join(" ").trimEnd());
}

/** Key-value lines of a composite literal, values aligned as gofmt aligns them. */
export function alignKeys(rows: Array<[string, string]>, indent: string): string[] {
  const width = Math.max(0, ...rows.map(([key]) => key.length + 1));
  return rows.map(([key, value]) => `${indent}${`${key}:`.padEnd(width)} ${value},`);
}

/** A composite literal; an empty one is `{}` on the opening line, as gofmt wants it. */
function composite(open: string, rows: string[], close: string): string[] {
  return rows.length ? [`${open}{`, ...rows, close] : [`${open}{${close.trimStart()}`];
}

function imports(groups: string[][]): string {
  const nonEmpty = groups.map((group) => [...new Set(group)].sort()).filter((group) => group.length);
  if (!nonEmpty.length) return "";
  return `import (\n${nonEmpty.map((group) => group.map((item) => `\t${item}`).join("\n")).join("\n\n")}\n)\n`;
}

const usesTime = (model: GoResource) => model.fields.some((field) => field.type === "datetime");

export function renderUpMigration(model: GoResource, migrate: string): string {
  const { names, fields } = model;
  const columns = [
    "    id uuid PRIMARY KEY DEFAULT gen_random_uuid()",
    ...fields.map((field) => {
      const parts = [`    ${field.column} ${sqlType(field)}`];
      if (!field.optional) parts.push("NOT NULL");
      if (field.type === "string") parts.push(`CHECK (char_length(${field.column}) BETWEEN 1 AND 255)`);
      if (field.type === "text") parts.push(`CHECK (char_length(${field.column}) <= 10000)`);
      if (field.type === "ref") parts.push(`REFERENCES ${field.refTable} (id) ON DELETE RESTRICT`);
      return parts.join(" ");
    }),
    "    created_at timestamptz NOT NULL DEFAULT now()",
    "    updated_at timestamptz NOT NULL DEFAULT now()",
  ];
  const indexes = [
    `-- Newest first, for the cursor pagination of GET /api/v1/${names.segment}.`,
    `CREATE INDEX ${names.feature}_created_at_id_idx ON ${names.feature} (created_at DESC, id DESC);`,
    ...fields.filter((field) => field.type === "ref").map((field) => `CREATE INDEX ${names.feature}_${field.column}_idx ON ${names.feature} (${field.column});`),
  ];
  return [
    `-- praxiflow add resource ${names.feature}: the ${names.feature} table (internal/modules/${model.pkg}).`,
    `-- Apply it with: ${migrate}`,
    `CREATE TABLE ${names.feature} (`,
    columns.join(",\n"),
    ");",
    ...indexes,
    "",
  ].join("\n");
}

export function renderDownMigration(model: GoResource): string {
  return `DROP TABLE ${model.names.feature};\n`;
}

export function renderDto(model: GoResource): string {
  const { names, fields } = model;
  const M = names.model;
  const timeImport = ['"time"'];
  const row = alignRows([
    ["ID", "string", '`json:"id"`'],
    ...fields.map((field) => [field.goName, rowType(field), `\`json:"${field.name}"\``]),
    ["CreatedAt", "time.Time", '`json:"createdAt"`'],
    ["UpdatedAt", "time.Time", '`json:"updatedAt"`'],
  ]);
  const create = alignRows(fields.map((field) => [field.goName, createType(field), `\`json:"${field.name}" binding:"${createBinding(field)}"\``]));
  const update = alignRows(fields.map((field) => [field.goName, `httpx.Optional[${baseType(field)}]`, `\`json:"${field.name}"\``]));
  const values = alignRows(fields.map((field) => [field.goName, rowType(field)]));
  const toValues = fields.map((field) => {
    if (field.optional) {
      return field.type === "string" || field.type === "text"
        ? [`\tif in.${field.goName} != nil {`, `\t\ttrimmed := httpx.Trim(*in.${field.goName})`, `\t\tvalues.${field.goName} = &trimmed`, `\t\thttpx.CheckText(details, "${field.name}", trimmed, 1, ${field.type === "string" ? 255 : 10000})`, "\t}"]
        : [`\tvalues.${field.goName} = in.${field.goName}`];
    }
    if (field.type === "string" || field.type === "text") {
      return [`\tvalues.${field.goName} = httpx.Trim(in.${field.goName})`, `\thttpx.CheckText(details, "${field.name}", values.${field.goName}, 1, ${field.type === "string" ? 255 : 10000})`];
    }
    if (["int", "float", "boolean", "datetime"].includes(field.type)) {
      return [`\tif in.${field.goName} != nil {`, `\t\tvalues.${field.goName} = *in.${field.goName}`, "\t}"];
    }
    return [`\tvalues.${field.goName} = in.${field.goName}`];
  }).flat();
  const changes = fields.map((field) => {
    const value = field.type === "string" || field.type === "text" ? `httpx.Trim(in.${field.goName}.Value)` : `in.${field.goName}.Value`;
    const lines = [`\tif in.${field.goName}.Set {`];
    lines.push(`\t\tswitch {`);
    lines.push(`\t\tcase in.${field.goName}.Null:`);
    if (field.optional) lines.push(`\t\t\tchanges = append(changes, Change{Column: "${field.column}", Value: nil})`);
    else lines.push(`\t\t\tdetails["${field.name}"] = append(details["${field.name}"], "Cannot be null.")`);
    lines.push("\t\tdefault:");
    lines.push(`\t\t\tvalue := ${value}`);
    if (field.type === "string" || field.type === "text") lines.push(`\t\t\thttpx.CheckText(details, "${field.name}", value, 1, ${field.type === "string" ? 255 : 10000})`);
    if (field.type === "uuid" || field.type === "ref") lines.push(`\t\t\thttpx.CheckValue(details, "${field.name}", value, "uuid")`);
    lines.push(`\t\t\tchanges = append(changes, Change{Column: "${field.column}", Value: value})`);
    lines.push("\t\t}", "\t}");
    return lines;
  }).flat();
  return [
    header(model.pkg),
    imports([timeImport, [`httpx "${model.module}/internal/http"`]]),
    `// ${M} is one ${names.label}, as the API returns it.`,
    `type ${M} struct {`,
    ...row,
    "}",
    "",
    "// Cursor is where the next page starts: the last row's createdAt and id, newest first.",
    "type Cursor struct {",
    ...alignRows([["CreatedAt", "time.Time", '`json:"createdAt"`'], ["ID", "string", '`json:"id"`']]),
    "}",
    "",
    `// ${M}Create is the body of POST /api/v1/${names.segment} (validated by its binding tags).`,
    `type ${M}Create struct {`,
    ...create,
    "}",
    "",
    `// ${M}Update is the body of PATCH /api/v1/${names.segment}/{id}: any of the fields; null clears an optional one.`,
    `type ${M}Update struct {`,
    ...update,
    "}",
    "",
    `// ${M}Values is what the repository writes for a new ${names.label}.`,
    `type ${M}Values struct {`,
    ...values,
    "}",
    "",
    "// Change is one column an update sets.",
    "type Change struct {",
    "\tColumn string",
    "\tValue  any",
    "}",
    "",
    "// values trims the text fields and checks what the binding tags cannot.",
    `func (in ${M}Create) values() (${M}Values, error) {`,
    `\tvar values ${M}Values`,
    "\tdetails := httpx.Details{}",
    ...toValues,
    "\tif len(details) > 0 {",
    `\t\treturn ${M}Values{}, httpx.Validation(details)`,
    "\t}",
    "\treturn values, nil",
    "}",
    "",
    "// changes are the columns the body sets, validated.",
    `func (in ${M}Update) changes() ([]Change, error) {`,
    "\tvar changes []Change",
    "\tdetails := httpx.Details{}",
    ...changes,
    "\tif len(details) > 0 {",
    "\t\treturn nil, httpx.Validation(details)",
    "\t}",
    "\tif len(changes) == 0 {",
    `\t\treturn nil, httpx.Validation(httpx.Details{"body": {"Give at least one field to change."}})`,
    "\t}",
    "\treturn changes, nil",
    "}",
    "",
    "// @praxis:dto",
    "",
  ].join("\n");
}

export function renderErrors(model: GoResource): string {
  const { names } = model;
  const M = names.model;
  return [
    header(model.pkg),
    imports([['"net/http"'], [`httpx "${model.module}/internal/http"`]]),
    "// The module's errors, in the shared envelope.",
    "var (",
    ...alignRows([
      [`Err${M}NotFound`, "=", `httpx.NotFound("${names.singularSnake}_not_found", "There is no ${names.label} with this id.")`],
      ["ErrReferenceNotFound", "=", 'httpx.NewError(http.StatusUnprocessableEntity, "reference_not_found", "A record this one references does not exist.")'],
      [`Err${M}InUse`, "=", `httpx.Conflict("${names.singularSnake}_in_use", "Other records reference this ${names.label}; delete or change them first.")`],
    ]),
    ")",
    "",
  ].join("\n");
}

export function renderRepository(model: GoResource): string {
  const { names, fields } = model;
  const M = names.model;
  const columns = ["id::text", ...fields.map(selectExpression), "created_at", "updated_at"].join(", ");
  const scanTargets = ["&item.ID", ...fields.map((field) => `&item.${field.goName}`), "&item.CreatedAt", "&item.UpdatedAt"].join(", ");
  const insertColumns = fields.map((field) => field.column).join(", ");
  const insertPlaceholders = fields.map((field, index) => placeholder(field, index + 1)).join(", ");
  const insertArguments = fields.map((field) => `values.${field.goName}`).join(", ");
  const uuidColumns = fields.filter((field) => field.type === "uuid" || field.type === "ref").map((field) => `"${field.column}": true`);
  const insert = fields.length
    ? [`\trow := r.db.QueryRow(ctx, \`INSERT INTO ${names.feature} (${insertColumns}) VALUES (${insertPlaceholders})`, `\t\tRETURNING \`+columns, ${insertArguments})`]
    : [`\trow := r.db.QueryRow(ctx, \`INSERT INTO ${names.feature} DEFAULT VALUES RETURNING \`+columns)`];
  return [
    header(model.pkg),
    imports([['"context"', '"errors"', '"fmt"', '"strings"'], ['"github.com/jackc/pgx/v5"', '"github.com/jackc/pgx/v5/pgconn"', '"github.com/jackc/pgx/v5/pgxpool"']]),
    `// columns are what every query reads, in the order scan${M} reads them.`,
    `const columns = "${columns}"`,
    "",
    "// Refusals the repository returns instead of a database error; the service maps them.",
    "var (",
    ...alignRows([
      ["errNotFound", "=", `errors.New("${names.label} not found")`],
      ["errMissingReference", "=", 'errors.New("a referenced row does not exist")'],
      ["errReferenced", "=", 'errors.New("other rows reference this row")'],
    ]),
    ")",
    "",
    `// repository is the data access of the ${names.feature} table: the only file of the module that queries.`,
    "type repository struct {",
    "\tdb *pgxpool.Pool",
    "}",
    "",
    "// NewRepository returns the module's data access.",
    "func NewRepository(db *pgxpool.Pool) Store { return repository{db: db} }",
    "",
    `func scan${M}(row pgx.Row) (${M}, error) {`,
    `\tvar item ${M}`,
    `\terr := row.Scan(${scanTargets})`,
    "\treturn item, err",
    "}",
    "",
    `func (r repository) List(ctx context.Context, limit int, after *Cursor) ([]${M}, error) {`,
    "\tquery := `SELECT ` + columns + ` FROM " + names.feature + " ORDER BY created_at DESC, id DESC LIMIT $1`",
    "\targs := []any{limit + 1}",
    "\tif after != nil {",
    "\t\tquery = `SELECT ` + columns + ` FROM " + names.feature + " WHERE (created_at, id) < ($2, $3::uuid) ORDER BY created_at DESC, id DESC LIMIT $1`",
    "\t\targs = append(args, after.CreatedAt, after.ID)",
    "\t}",
    "\trows, err := r.db.Query(ctx, query, args...)",
    "\tif err != nil {",
    "\t\treturn nil, err",
    "\t}",
    `\treturn pgx.CollectRows(rows, func(row pgx.CollectableRow) (${M}, error) { return scan${M}(row) })`,
    "}",
    "",
    `func (r repository) Create(ctx context.Context, values ${M}Values) (${M}, error) {`,
    ...insert,
    `\titem, err := scan${M}(row)`,
    "\treturn item, refusal(err, errMissingReference)",
    "}",
    "",
    `func (r repository) Get(ctx context.Context, id string) (${M}, error) {`,
    `\titem, err := scan${M}(r.db.QueryRow(ctx, \`SELECT \`+columns+\` FROM ${names.feature} WHERE id = $1::uuid\`, id))`,
    "\treturn item, refusal(err, errMissingReference)",
    "}",
    "",
    "// uuidColumns are cast from text when an update sets them.",
    `var uuidColumns = map[string]bool{${uuidColumns.join(", ")}}`,
    "",
    `func (r repository) Update(ctx context.Context, id string, changes []Change) (${M}, error) {`,
    "\tsets := make([]string, 0, len(changes)+1)",
    "\targs := []any{id}",
    "\tfor _, change := range changes {",
    "\t\targs = append(args, change.Value)",
    "\t\tcast := \"\"",
    "\t\tif uuidColumns[change.Column] {",
    "\t\t\tcast = \"::uuid\"",
    "\t\t}",
    "\t\t// Column names come from the module's own Change list, never from the request.",
    "\t\tsets = append(sets, fmt.Sprintf(\"%s = $%d%s\", change.Column, len(args), cast))",
    "\t}",
    "\tsets = append(sets, \"updated_at = now()\")",
    `\tquery := \`UPDATE ${names.feature} SET \` + strings.Join(sets, ", ") + \` WHERE id = $1::uuid RETURNING \` + columns`,
    `\titem, err := scan${M}(r.db.QueryRow(ctx, query, args...))`,
    "\treturn item, refusal(err, errMissingReference)",
    "}",
    "",
    "func (r repository) Delete(ctx context.Context, id string) error {",
    `\ttag, err := r.db.Exec(ctx, \`DELETE FROM ${names.feature} WHERE id = $1::uuid\`, id)`,
    "\tif err != nil {",
    "\t\treturn refusal(err, errReferenced)",
    "\t}",
    "\tif tag.RowsAffected() == 0 {",
    "\t\treturn errNotFound",
    "\t}",
    "\treturn nil",
    "}",
    "",
    "// refusal turns the database's answers the service handles into the refusals above:",
    "// no row is errNotFound, a foreign-key violation is foreignKey.",
    "func refusal(err, foreignKey error) error {",
    "\tvar pgErr *pgconn.PgError",
    "\tswitch {",
    "\tcase err == nil:",
    "\t\treturn nil",
    "\tcase errors.Is(err, pgx.ErrNoRows):",
    "\t\treturn errNotFound",
    "\tcase errors.As(err, &pgErr) && pgErr.Code == \"23503\":",
    "\t\treturn foreignKey",
    "\t}",
    "\treturn err",
    "}",
    "",
  ].join("\n");
}

export function renderService(model: GoResource): string {
  const { names } = model;
  const M = names.model;
  return [
    header(model.pkg),
    imports([['"context"', '"errors"', '"regexp"'], [`httpx "${model.module}/internal/http"`]]),
    "// Store is the data access the service needs (repository.go implements it; the tests use one in memory).",
    "type Store interface {",
    `\tList(ctx context.Context, limit int, after *Cursor) ([]${M}, error)`,
    `\tCreate(ctx context.Context, values ${M}Values) (${M}, error)`,
    `\tGet(ctx context.Context, id string) (${M}, error)`,
    `\tUpdate(ctx context.Context, id string, changes []Change) (${M}, error)`,
    "\tDelete(ctx context.Context, id string) error",
    "}",
    "",
    `// Service holds the business rules of ${names.labelPlural}. It knows nothing about HTTP;`,
    "// other modules call its exported methods.",
    "type Service struct {",
    "\tstore Store",
    "}",
    "",
    "// NewService returns the service over a store.",
    "func NewService(store Store) *Service { return &Service{store: store} }",
    "",
    "var uuidPattern = regexp.MustCompile(`^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$`)",
    "",
    `// List is one page of ${names.labelPlural}, newest first.`,
    `func (s *Service) List(ctx context.Context, page httpx.PageRequest) (httpx.Page[${M}], error) {`,
    "\tvar after *Cursor",
    "\tif page.Cursor != \"\" {",
    "\t\tvar cursor Cursor",
    "\t\tif err := httpx.DecodeCursor(page.Cursor, &cursor); err != nil || !uuidPattern.MatchString(cursor.ID) {",
    `\t\t\treturn httpx.Page[${M}]{}, httpx.Validation(httpx.Details{"cursor": {"The cursor is not valid. Use the nextCursor of the previous page."}})`,
    "\t\t}",
    "\t\tafter = &cursor",
    "\t}",
    "\trows, err := s.store.List(ctx, page.Limit, after)",
    "\tif err != nil {",
    `\t\treturn httpx.Page[${M}]{}, err`,
    "\t}",
    `\treturn httpx.NewPage(rows, page.Limit, func(item ${M}) any { return Cursor{CreatedAt: item.CreatedAt, ID: item.ID} }), nil`,
    "}",
    "",
    `// Create stores a new ${names.label}.`,
    `func (s *Service) Create(ctx context.Context, in ${M}Create) (${M}, error) {`,
    "\tvalues, err := in.values()",
    "\tif err != nil {",
    `\t\treturn ${M}{}, err`,
    "\t}",
    "\titem, err := s.store.Create(ctx, values)",
    "\treturn item, mapRefusal(err)",
    "}",
    "",
    `// Get is one ${names.label}; an id that is not a UUID is simply not found.`,
    `func (s *Service) Get(ctx context.Context, id string) (${M}, error) {`,
    "\tif !uuidPattern.MatchString(id) {",
    `\t\treturn ${M}{}, Err${M}NotFound`,
    "\t}",
    "\titem, err := s.store.Get(ctx, id)",
    "\treturn item, mapRefusal(err)",
    "}",
    "",
    "// Update changes the fields the body names.",
    `func (s *Service) Update(ctx context.Context, id string, in ${M}Update) (${M}, error) {`,
    "\tif !uuidPattern.MatchString(id) {",
    `\t\treturn ${M}{}, Err${M}NotFound`,
    "\t}",
    "\tchanges, err := in.changes()",
    "\tif err != nil {",
    `\t\treturn ${M}{}, err`,
    "\t}",
    "\titem, err := s.store.Update(ctx, id, changes)",
    "\treturn item, mapRefusal(err)",
    "}",
    "",
    `// Delete removes a ${names.label}; it is refused while other records reference it.`,
    "func (s *Service) Delete(ctx context.Context, id string) error {",
    "\tif !uuidPattern.MatchString(id) {",
    `\t\treturn Err${M}NotFound`,
    "\t}",
    "\treturn mapRefusal(s.store.Delete(ctx, id))",
    "}",
    "",
    "func mapRefusal(err error) error {",
    "\tswitch {",
    "\tcase errors.Is(err, errNotFound):",
    `\t\treturn Err${M}NotFound`,
    "\tcase errors.Is(err, errMissingReference):",
    "\t\treturn ErrReferenceNotFound",
    "\tcase errors.Is(err, errReferenced):",
    `\t\treturn Err${M}InUse`,
    "\t}",
    "\treturn err",
    "}",
    "",
    "// @praxis:service",
    "",
  ].join("\n");
}

export function renderHandler(model: GoResource): string {
  const M = model.names.model;
  const body = (variable: string) => [
    `\tvar ${variable} ${M}${variable === "create" ? "Create" : "Update"}`,
    `\tif err := httpx.BindJSON(c, &${variable}); err != nil {`,
    "\t\thttpx.Fail(c, err)",
    "\t\treturn",
    "\t}",
  ];
  const failOn = ["\tif err != nil {", "\t\thttpx.Fail(c, err)", "\t\treturn", "\t}"];
  return [
    header(model.pkg),
    imports([['"net/http"'], ['"github.com/gin-gonic/gin"'], [`httpx "${model.module}/internal/http"`]]),
    "// handler is transport only: bind and validate, call the service, map the result.",
    "type handler struct {",
    "\tservice *Service",
    "}",
    "",
    "func (h handler) list(c *gin.Context) {",
    "\tpage, err := httpx.ParsePage(c)",
    ...failOn,
    "\tresult, err := h.service.List(c.Request.Context(), page)",
    ...failOn,
    "\tc.JSON(http.StatusOK, result)",
    "}",
    "",
    "func (h handler) create(c *gin.Context) {",
    ...body("create"),
    "\titem, err := h.service.Create(c.Request.Context(), create)",
    ...failOn,
    "\tc.JSON(http.StatusCreated, item)",
    "}",
    "",
    "func (h handler) get(c *gin.Context) {",
    "\titem, err := h.service.Get(c.Request.Context(), c.Param(\"id\"))",
    ...failOn,
    "\tc.JSON(http.StatusOK, item)",
    "}",
    "",
    "func (h handler) update(c *gin.Context) {",
    ...body("update"),
    "\titem, err := h.service.Update(c.Request.Context(), c.Param(\"id\"), update)",
    ...failOn,
    "\tc.JSON(http.StatusOK, item)",
    "}",
    "",
    "func (h handler) remove(c *gin.Context) {",
    "\tif err := h.service.Delete(c.Request.Context(), c.Param(\"id\")); err != nil {",
    "\t\thttpx.Fail(c, err)",
    "\t\treturn",
    "\t}",
    "\tc.Status(http.StatusNoContent)",
    "}",
    "",
    "// @praxis:handlers",
    "",
  ].join("\n");
}

export function renderModule(model: GoResource): string {
  const { names } = model;
  const collection = `/${names.segment}`;
  return [
    `// Package ${model.pkg} is the ${names.labelPlural} feature module (praxiflow add resource ${names.feature}):`,
    "//",
    `//\tGET    /api/v1${collection}        one page, newest first (?limit=&cursor=)`,
    `//\tPOST   /api/v1${collection}        create`,
    `//\tGET    /api/v1${collection}/{id}   one ${names.label}`,
    `//\tPATCH  /api/v1${collection}/{id}   change the fields in the body`,
    `//\tDELETE /api/v1${collection}/{id}   delete`,
    "//",
    "// handler.go -> service.go -> repository.go; other modules call the Service's exported methods.",
    header(model.pkg),
    imports([['"github.com/gin-gonic/gin"']]),
    "// Register mounts the module's routes under /api/v1 (cmd/api/routes.go).",
    "func Register(api *gin.RouterGroup, service *Service) {",
    "\th := handler{service: service}",
    "\t// @praxis:endpoints",
    `\tapi.GET("${collection}", h.list)`,
    `\tapi.POST("${collection}", h.create)`,
    `\tapi.GET("${collection}/:id", h.get)`,
    `\tapi.PATCH("${collection}/:id", h.update)`,
    `\tapi.DELETE("${collection}/:id", h.remove)`,
    "}",
    "",
  ].join("\n");
}

/** The JSON body of a create request with every required field, as Go map entries. */
function createBody(model: GoResource): string[] {
  return alignKeys(model.fields.filter((field) => !field.optional).map((field) => [`"${field.name}"`, jsonSample(field)]), "\t\t");
}

export function renderUnitTest(model: GoResource): string {
  const { names, fields } = model;
  const M = names.model;
  const applyChange = fields.map((field) => {
    const target = `item.${field.goName}`;
    const type = rowType(field);
    if (field.optional) {
      return [
        `\t\t\tcase "${field.column}":`,
        `\t\t\t\tif change.Value == nil {`,
        `\t\t\t\t\t${target} = nil`,
        "\t\t\t\t} else {",
        `\t\t\t\t\tvalue := change.Value.(${type.slice(1)})`,
        `\t\t\t\t\t${target} = &value`,
        "\t\t\t\t}",
      ];
    }
    return [`\t\t\tcase "${field.column}":`, `\t\t\t\t${target} = change.Value.(${type})`];
  }).flat();
  const literal = alignKeys([
    ["ID", "sampleUUID(s.next)"],
    ...fields.map((field): [string, string] => [field.goName, `values.${field.goName}`]),
    ["CreatedAt", "created"],
    ["UpdatedAt", "created"],
  ], "\t\t");
  const firstText = fields.find((field) => !field.optional && (field.type === "string" || field.type === "text"));
  const changeable = fields.find((field) => ["string", "text", "int", "float", "boolean"].includes(field.type));
  const changeValue = changeable
    ? { string: '"Changed"', text: '"Changed text"', int: "99", float: "9.25", boolean: "true" }[changeable.type as "string"]
    : undefined;
  const needsFmt = fields.some((field) => !field.optional && (field.type === "string" || field.type === "text"));
  const needsTime = usesTime(model);
  const needsSampleUUID = fields.some((field) => !field.optional && (field.type === "uuid" || field.type === "ref"));
  const lines = [
    header(model.pkg),
    imports([
      ['"context"', '"encoding/json"', '"fmt"', '"io"', '"log/slog"', '"net/http"', '"net/http/httptest"', '"sort"', '"strings"', '"sync"', '"testing"', '"time"'],
      ['"github.com/gin-gonic/gin"'],
      [`"${model.module}/internal/config"`, `httpx "${model.module}/internal/http"`],
    ]),
    `// memoryStore is the Store in memory, with the repository's rules, so these tests need no database.`,
    "type memoryStore struct {",
    "\tmu    sync.Mutex",
    `\titems map[string]${M}`,
    "\tnext  int",
    "}",
    "",
    `func newMemoryStore() *memoryStore { return &memoryStore{items: map[string]${M}{}} }`,
    "",
    "func sampleUUID(variant int) string { return fmt.Sprintf(\"00000000-0000-4000-8000-%012d\", variant) }",
    "",
    `func (s *memoryStore) List(_ context.Context, limit int, after *Cursor) ([]${M}, error) {`,
    "\ts.mu.Lock()",
    "\tdefer s.mu.Unlock()",
    `\titems := make([]${M}, 0, len(s.items))`,
    "\tfor _, item := range s.items {",
    "\t\tif after == nil || item.CreatedAt.Before(after.CreatedAt) || (item.CreatedAt.Equal(after.CreatedAt) && item.ID < after.ID) {",
    "\t\t\titems = append(items, item)",
    "\t\t}",
    "\t}",
    "\tsort.Slice(items, func(i, j int) bool {",
    "\t\tif !items[i].CreatedAt.Equal(items[j].CreatedAt) {",
    "\t\t\treturn items[i].CreatedAt.After(items[j].CreatedAt)",
    "\t\t}",
    "\t\treturn items[i].ID > items[j].ID",
    "\t})",
    "\tif len(items) > limit+1 {",
    "\t\titems = items[:limit+1]",
    "\t}",
    "\treturn items, nil",
    "}",
    "",
    `func (s *memoryStore) Create(_ context.Context, values ${M}Values) (${M}, error) {`,
    "\ts.mu.Lock()",
    "\tdefer s.mu.Unlock()",
    "\ts.next++",
    "\tcreated := time.Date(2026, 1, 1, 0, 0, s.next, 0, time.UTC)",
    `\titem := ${M}{`,
    ...literal,
    "\t}",
    "\ts.items[item.ID] = item",
    "\treturn item, nil",
    "}",
    "",
    `func (s *memoryStore) Get(_ context.Context, id string) (${M}, error) {`,
    "\ts.mu.Lock()",
    "\tdefer s.mu.Unlock()",
    "\titem, ok := s.items[id]",
    "\tif !ok {",
    `\t\treturn ${M}{}, errNotFound`,
    "\t}",
    "\treturn item, nil",
    "}",
    "",
    `func (s *memoryStore) Update(_ context.Context, id string, changes []Change) (${M}, error) {`,
    "\ts.mu.Lock()",
    "\tdefer s.mu.Unlock()",
    "\titem, ok := s.items[id]",
    "\tif !ok {",
    `\t\treturn ${M}{}, errNotFound`,
    "\t}",
    ...(fields.length
      ? ["\tfor _, change := range changes {", "\t\tswitch change.Column {", ...applyChange.map((line) => line.slice(1)), "\t\t}", "\t}"]
      : ["\t_ = changes"]),
    "\titem.UpdatedAt = item.UpdatedAt.Add(time.Second)",
    "\ts.items[id] = item",
    "\treturn item, nil",
    "}",
    "",
    "func (s *memoryStore) Delete(_ context.Context, id string) error {",
    "\ts.mu.Lock()",
    "\tdefer s.mu.Unlock()",
    "\tif _, ok := s.items[id]; !ok {",
    "\t\treturn errNotFound",
    "\t}",
    "\tdelete(s.items, id)",
    "\treturn nil",
    "}",
    "",
    "// testEngine is the project's engine (internal/http) with this module mounted on a memory store.",
    "func testEngine(t *testing.T) *gin.Engine {",
    "\tt.Helper()",
    "\tcfg, err := config.Load(func(string) string { return \"\" })",
    "\tif err != nil {",
    "\t\tt.Fatal(err)",
    "\t}",
    "\tlog := slog.New(slog.NewJSONHandler(io.Discard, nil))",
    "\tengine, err := httpx.New(httpx.Options{Config: cfg, Log: log, Health: httpx.NewHealth(log, time.Second)})",
    "\tif err != nil {",
    "\t\tt.Fatal(err)",
    "\t}",
    "\tRegister(engine.Group(httpx.APIPrefix), NewService(newMemoryStore()))",
    "\treturn engine",
    "}",
    "",
    "func call(t *testing.T, engine *gin.Engine, method, path string, body any) (int, map[string]any) {",
    "\tt.Helper()",
    "\tvar reader io.Reader",
    "\tif body != nil {",
    "\t\tencoded, err := json.Marshal(body)",
    "\t\tif err != nil {",
    "\t\t\tt.Fatal(err)",
    "\t\t}",
    "\t\treader = strings.NewReader(string(encoded))",
    "\t}",
    "\trequest := httptest.NewRequest(method, path, reader)",
    "\trequest.Header.Set(\"Content-Type\", \"application/json\")",
    "\trecorder := httptest.NewRecorder()",
    "\tengine.ServeHTTP(recorder, request)",
    "\tvar decoded map[string]any",
    "\tif recorder.Body.Len() > 0 {",
    "\t\tif err := json.Unmarshal(recorder.Body.Bytes(), &decoded); err != nil {",
    "\t\t\tt.Fatalf(\"%s %s answered %d with %q\", method, path, recorder.Code, recorder.Body.String())",
    "\t\t}",
    "\t}",
    "\treturn recorder.Code, decoded",
    "}",
    "",
    "func errorCode(body map[string]any) string {",
    "\tenvelope, _ := body[\"error\"].(map[string]any)",
    "\tcode, _ := envelope[\"code\"].(string)",
    "\treturn code",
    "}",
    "",
    `func valid${M}(variant int) map[string]any {`,
    ...composite("\treturn map[string]any", createBody(model), "\t}"),
    "}",
    "",
    `func TestCreateGetListUpdateAndDelete${M}(t *testing.T) {`,
    "\tengine := testEngine(t)",
    "\tvar ids []string",
    "\tfor variant := 1; variant <= 3; variant++ {",
    `\t\tstatus, body := call(t, engine, http.MethodPost, "/api/v1/${names.segment}", valid${M}(variant))`,
    "\t\tif status != http.StatusCreated {",
    "\t\t\tt.Fatalf(\"create answered %d: %v\", status, body)",
    "\t\t}",
    "\t\tids = append(ids, body[\"id\"].(string))",
    "\t}",
    `\tstatus, body := call(t, engine, http.MethodGet, "/api/v1/${names.segment}/"+ids[0], nil)`,
    "\tif status != http.StatusOK || body[\"id\"] != ids[0] {",
    "\t\tt.Fatalf(\"get answered %d: %v\", status, body)",
    "\t}",
    "",
    "\t// Two pages of two, newest first.",
    `\tstatus, body = call(t, engine, http.MethodGet, "/api/v1/${names.segment}?limit=2", nil)`,
    "\titems, _ := body[\"items\"].([]any)",
    "\tcursor, _ := body[\"nextCursor\"].(string)",
    "\tif status != http.StatusOK || len(items) != 2 || cursor == \"\" || items[0].(map[string]any)[\"id\"] != ids[2] {",
    "\t\tt.Fatalf(\"the first page was %d: %v\", status, body)",
    "\t}",
    `\tstatus, body = call(t, engine, http.MethodGet, "/api/v1/${names.segment}?limit=2&cursor="+cursor, nil)`,
    "\titems, _ = body[\"items\"].([]any)",
    "\tif status != http.StatusOK || len(items) != 1 || body[\"nextCursor\"] != nil || items[0].(map[string]any)[\"id\"] != ids[0] {",
    "\t\tt.Fatalf(\"the last page was %d: %v\", status, body)",
    "\t}",
    "",
    ...(changeable
      ? [
          `\tstatus, body = call(t, engine, http.MethodPatch, "/api/v1/${names.segment}/"+ids[0], map[string]any{"${changeable.name}": ${changeValue}})`,
          `\tif status != http.StatusOK || fmt.Sprint(body["${changeable.name}"]) != ${JSON.stringify(String(changeValue).replace(/^"|"$/g, ""))} {`,
          "\t\tt.Fatalf(\"update answered %d: %v\", status, body)",
          "\t}",
        ]
      : []),
    `\tif status, body = call(t, engine, http.MethodPatch, "/api/v1/${names.segment}/"+ids[0], map[string]any{}); status != http.StatusUnprocessableEntity {`,
    "\t\tt.Errorf(\"an empty update answered %d: %v\", status, body)",
    "\t}",
    `\tif status, _ = call(t, engine, http.MethodDelete, "/api/v1/${names.segment}/"+ids[0], nil); status != http.StatusNoContent {`,
    "\t\tt.Fatalf(\"delete answered %d\", status)",
    "\t}",
    `\tif status, body = call(t, engine, http.MethodGet, "/api/v1/${names.segment}/"+ids[0], nil); status != http.StatusNotFound || errorCode(body) != "${names.singularSnake}_not_found" {`,
    "\t\tt.Errorf(\"a deleted ${names.label} answered %d: %v\", status, body)",
    "\t}",
    "}",
    "",
    `func TestInvalid${M}RequestsAreRefused(t *testing.T) {`,
    "\tengine := testEngine(t)",
    `\tif status, body := call(t, engine, http.MethodGet, "/api/v1/${names.segment}/not-a-uuid", nil); status != http.StatusNotFound {`,
    "\t\tt.Errorf(\"a malformed id answered %d: %v\", status, body)",
    "\t}",
    `\tif status, body := call(t, engine, http.MethodPost, "/api/v1/${names.segment}", map[string]any{"unexpected": true}); status != http.StatusUnprocessableEntity || errorCode(body) != "validation_failed" {`,
    "\t\tt.Errorf(\"an unknown field answered %d: %v\", status, body)",
    "\t}",
    ...(firstText
      ? [
          `\tblank := valid${M}(1)`,
          `\tblank["${firstText.name}"] = "   "`,
          `\tif status, body := call(t, engine, http.MethodPost, "/api/v1/${names.segment}", blank); status != http.StatusUnprocessableEntity {`,
          "\t\tt.Errorf(\"a blank ${firstText.name} answered %d: %v\", status, body)",
          "\t}",
        ]
      : []),
    `\tif status, body := call(t, engine, http.MethodGet, "/api/v1/${names.segment}?cursor=not-a-cursor", nil); status != http.StatusUnprocessableEntity {`,
    "\t\tt.Errorf(\"a forged cursor answered %d: %v\", status, body)",
    "\t}",
    "}",
    "",
    "// Keep the helpers referenced whatever fields the resource has.",
    "var _ = []any{fmt.Sprint, time.Now, sampleUUID}",
    "",
  ];
  void needsFmt;
  void needsTime;
  void needsSampleUUID;
  void goSample;
  return lines.join("\n");
}

export function renderIntegrationTest(model: GoResource): string {
  const { names, fields } = model;
  const M = names.model;
  const external = fields.filter((field) => field.type === "ref" && !field.self && !field.optional);
  const values = alignKeys(fields.filter((field) => !field.optional).map((field): [string, string] => [
    field.goName,
    field.type === "ref" ? `refs["${field.name}"]` : goSample(field).replace(/variant/g, "1"),
  ]), "\t\t");
  const usesFmt = fields.some((field) => !field.optional && (field.type === "string" || field.type === "text"));
  const usesTimeValue = fields.some((field) => !field.optional && field.type === "datetime");
  const usesUUID = fields.some((field) => !field.optional && field.type === "uuid");
  return [
    "//go:build integration",
    "",
    header(model.pkg),
    imports([
      ['"context"', '"errors"', '"io"', '"log/slog"', '"os"', '"testing"', ...(usesFmt ? ['"fmt"'] : []), ...(usesTimeValue ? ['"time"'] : [])],
      ['"github.com/jackc/pgx/v5/pgxpool"'],
      [`"${model.module}/db"`, `"${model.module}/internal/platform/database"`, ...(external.length ? [`"${model.module}/internal/platform/database/databasetest"`] : [])],
    ]),
    `// Test${M}Repository runs the repository against PostgreSQL at DATABASE_URL, migrated by the`,
    "// test itself; praxiflow verify and CI provide the database. It fails loudly without one.",
    `func Test${M}Repository(t *testing.T) {`,
    "\turl := os.Getenv(\"DATABASE_URL\")",
    "\tif url == \"\" {",
    "\t\tt.Fatal(\"DATABASE_URL is not set: integration tests need PostgreSQL (praxiflow verify and CI start one)\")",
    "\t}",
    "\tctx := context.Background()",
    "\tpool, err := pgxpool.New(ctx, url)",
    "\tif err != nil {",
    "\t\tt.Fatal(err)",
    "\t}",
    "\tdefer pool.Close()",
    "\tif _, err := database.Migrate(ctx, pool, db.Migrations(), slog.New(slog.NewJSONHandler(io.Discard, nil))); err != nil {",
    "\t\tt.Fatal(err)",
    "\t}",
    "\trefs := map[string]string{}",
    ...external.flatMap((field) => [
      `\tref${field.goName}, cleanup${field.goName}, err := databasetest.InsertRow(ctx, pool, "${field.refTable}")`,
      "\tif err != nil {",
      "\t\tt.Fatal(err)",
      "\t}",
      `\tdefer cleanup${field.goName}()`,
      `\trefs["${field.name}"] = ref${field.goName}`,
    ]),
    "\t_ = refs",
    "",
    "\tstore := NewRepository(pool)",
    ...composite(`\tcreated, err := store.Create(ctx, ${M}Values`, values, "\t})"),
    "\tif err != nil {",
    "\t\tt.Fatal(err)",
    "\t}",
    "\tdefer func() { _ = store.Delete(ctx, created.ID) }()",
    "\tfound, err := store.Get(ctx, created.ID)",
    "\tif err != nil || found.ID != created.ID {",
    "\t\tt.Fatalf(\"get = %+v (%v)\", found, err)",
    "\t}",
    "\tpage, err := store.List(ctx, 100, nil)",
    "\tif err != nil || len(page) == 0 {",
    "\t\tt.Fatalf(\"list = %d rows (%v)\", len(page), err)",
    "\t}",
    `\tif _, err := store.Update(ctx, created.ID, nil); err != nil {`,
    "\t\tt.Fatalf(\"an update that only touches updated_at failed: %v\", err)",
    "\t}",
    "\tif err := store.Delete(ctx, created.ID); err != nil {",
    "\t\tt.Fatal(err)",
    "\t}",
    "\tif _, err := store.Get(ctx, created.ID); !errors.Is(err, errNotFound) {",
    "\t\tt.Errorf(\"a deleted row gave %v\", err)",
    "\t}",
    ...(usesUUID ? ["\t_ = sampleUUID"] : []),
    "}",
    "",
  ].join("\n");
}
