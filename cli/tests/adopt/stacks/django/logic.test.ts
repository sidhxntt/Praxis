import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { composeServed } from "../../../../src/adopt/foundation";
import { compareLogic, LogicDifference, LogicReport } from "../../../../src/adopt/logic";
import { movedLogic } from "../../../../src/adopt/stacks/django/checks";
import { connectPython, readPython } from "../../../../src/adopt/stacks/django/logic";
import type { DjangoState } from "../../../../src/adopt/stacks/django/state";
import { validateConfig } from "../../../../src/config/schema";
import type { Tree } from "../../../../src/lifecycle/tree";
import { cleanupScratch, commit, git, read, write } from "../../helpers";
import { adoptedByHand } from "./handAdopted";

/*
 * What stage 3 did to the business logic of a Django project: the fixture
 * adopted by hand is a faithful move, so little is left to read, and every
 * edit planted in it must be named.
 */

afterAll(cleanupScratch);

const line = ({ kind, before, after }: LogicDifference) => (before === null ? `new ${kind}: ${after}` : after === null ? `gone ${kind}: ${before}` : `changed ${kind}: ${before} -> ${after}`);
const lines = (report: LogicReport): string[] => report.functions.flatMap((item) => item.differences.map((difference) => `${item.name}: ${line(difference)}`));

/** Compares files that are given as text. */
function compare(before: Record<string, string>, after: Record<string, string>): string[] {
  const units = (files: Record<string, string>) => Object.entries(files).flatMap(([file, text]) => readPython(file, text));
  const [old, now] = [units(before), units(after)];
  connectPython(old, now, new Map(Object.entries(before)), new Set(Object.keys(after)));
  return lines(compareLogic({ before: old, after: now, known: [] }));
}
const one = (before: string, after: string) => compare({ "a.py": before }, { "b.py": after });

describe("the fixture, adopted by hand", () => {
  let root: string;
  let state: DjangoState;
  let foundation: Tree;
  let faithful: LogicReport;

  beforeAll(async () => {
    const adopted = await adoptedByHand();
    root = adopted.root;
    commit(root, "adopted");
    state = { ...adopted.state, startCommit: git(root, "rev-parse", "main").trim() };
    foundation = await composeServed(validateConfig(state.config), state);
    faithful = await movedLogic(root, state, foundation);
  }, 120_000);

  it("leaves a short list after a faithful move, and only of what the move did change", () => {
    expect(faithful).toMatchObject({ compared: 23, same: 12, moved: 9, unread: [] });
    expect(lines(faithful).sort()).toEqual([
      // By hand: the second error format, the names of two variables, and what a split asks in another way.
      "Loan.tool: new text: \"catalog.Tool\"",
      "LoanView.get: new query: Loan.all()",
      "SummarySerializer.at_home: new field: at_home: IntegerField",
      "SummarySerializer.cents: new field: cents: IntegerField",
      "assert_production_safe: new condition: read_boolean(source, \"DEBUG\", False)",
      "borrow: new query: .count()",
    ]);
  });

  it.each([
    ["a comparison", "modules/loans/services.py", "if late > 0:", "if late >= 0:", "bring_back: changed condition: late > 0 -> late >= 0"],
    ["a limit", "modules/loans/services.py", "MOST_AT_HOME = 3", "MOST_AT_HOME = 5", "MOST_AT_HOME: changed number: MOST_AT_HOME: 3 -> MOST_AT_HOME: 5"],
    ["a constant in a calculation", "modules/catalog/pricing.py", "total * 90 // 100", "total * 95 // 100", "rental_cents: changed calculation: total * 90 // 100 -> total * 95 // 100"],
    ["an operator", "modules/catalog/pricing.py", "return max(total, day_cents)", "return min(total, day_cents)", "rental_cents: gone call: max()"],
    ["a message", "modules/loans/services.py", '"Bring a tool back first."', '"Please bring a tool back first."', 'borrow: changed text: "Bring a tool back first." -> "Please bring a tool back first."'],
    ["a filter of a query", "modules/catalog/repositories.py", ".filter(pk=tool_id, retired=False)", ".filter(pk=tool_id)", "borrow: gone field: filter.retired: False"],
    ["a lock", "modules/catalog/repositories.py", "Tool.objects.select_for_update().filter(", "Tool.objects.filter(", "borrow: changed query: Tool.select_for_update()"],
    ["whose rows they are", "modules/loans/services.py", "repositories.every(), pk=pk, member=member)", "repositories.every(), pk=pk)", "LoanView.get: gone field: get_object_or_404.member"],
    ["a permission", "modules/catalog/views.py", "permission_classes = [StaffWrites]", "permission_classes = []", "ToolViewSet.permission_classes: changed field: permission_classes: [StaffWrites] -> permission_classes: []"],
    ["who may sign up", "modules/members/views.py", "permission_classes = [AllowAny]", "permission_classes = [AllowAny, IsAdminUser]", "SignupView.permission_classes: changed field: permission_classes: [AllowAny] -> permission_classes: [AllowAny , IsAdminUser]"],
    ["the method of an action", "modules/catalog/views.py", 'methods=["post"]', 'methods=["post", "get"]', "ToolViewSet.retire: changed field: @action"],
    ["a transaction", "modules/loans/services.py", "@transaction.atomic\n", "", "borrow: gone field: @atomic: yes"],
    ["a field of an answer", "modules/members/serializers.py", '"nickname", "is_staff"]', '"nickname"]', 'MemberSerializer.Meta.fields: gone text: "is_staff"'],
    ["a field that may be written", "modules/catalog/serializers.py", 'read_only_fields = ["retired"]', "read_only_fields = []", 'ToolSerializer.Meta.read_only_fields: gone text: "retired"'],
    ["an exception", "modules/members/services.py", "raise AuthenticationFailed(", "raise PermissionDenied(", "gone call: AuthenticationFailed()"],
    ["the order of a list", "modules/loans/models.py", 'ordering = ["-id"]', 'ordering = ["id"]', 'Loan.Meta.ordering: changed text: "-id" -> "id"'],
    ["a page", "core/http/pages.py", "max_page_size = 50", "max_page_size = 500", "Pages.max_page_size: changed number: max_page_size: 50 -> max_page_size: 500"],
    ["a flag of an account", "modules/members/managers.py", 'extra.setdefault("is_staff", False)', 'extra.setdefault("is_staff", True)', "MemberManager.create_user: changed field: is_staff: False -> is_staff: True"],
  ])("names %s that was changed on the way", async (_name, file, from, to, expected) => {
    const text = await read(root, file);
    expect(text.split(from).length, file).toBeGreaterThan(1);
    await write(root, { [file]: text.replace(from, to) });
    try {
      const found = lines(await movedLogic(root, state, foundation)).filter((item) => !lines(faithful).includes(item));
      expect(found.length, "nothing was named").toBeGreaterThan(0);
      expect(found.join("\n")).toContain(expected);
    } finally {
      await write(root, { [file]: text });
    }
  }, 60_000);
});

describe("readPython", () => {
  it.each<[string, string, string]>([
    ["layout, quotes and brackets", "def f(a, b):\n    return g(a, 'x', key={'k': 1})\n\ndef g(*a, **k): ...\n", 'def f(\n    a,\n    b,\n):\n    # why\n    return (\n        g(\n            a,\n            "x",\n            key={\n                "k": 1,\n            },\n        )\n    )\n\n\ndef g(*a, **k): ...\n'],
    ["types and docstrings", "def f(a, b=2):\n    total = a + b\n    return total\n", 'def f(a: int, b: int = 2) -> "int":\n    """Adds."""\n    total: int = a + b\n    return total\n'],
    ["a long text on several lines", 'x = "one two three"\n', 'x = (\n    "one "\n    "two three"\n)\n'],
    ["a class with a type in brackets", "class A(Serializer):\n    x = IntegerField()\n", 'class A(Serializer[Any]):\n    """An A."""\n\n    x = IntegerField()\n'],
    ["how a view is described for the API's document", "@api_view([\"GET\"])\ndef f(request):\n    return 1\n", '@extend_schema(responses={200: A})\n@api_view(["GET"])\ndef f(request: Request) -> Response:\n    return 1\n'],
    ["where a name comes from", "from .views import B\nclass A:\n    serializer_class = B\n", "from . import views\nclass A:\n    serializer_class = views.B\n"],
    ["how a function of Python's own is imported", "import secrets\nfrom django.utils import timezone\nfrom datetime import datetime\ndef f(a): return secrets.choice(a), timezone.now(), datetime.now()\n", "from secrets import choice as pick\nfrom django.utils.timezone import now\nimport datetime as dt\ndef f(a): return pick(a), now(), dt.datetime.now()\n"],
    ["an import only for types", "import x\ndef f(): return x.go()\n", "from typing import TYPE_CHECKING\nimport x\nif TYPE_CHECKING:\n    from y import Z\ndef f(): return x.go()\n"],
  ])("does not mind %s", (_name, before, after) => {
    expect(one(before, after)).toEqual([]);
  });

  it("follows a query from a view to a repository", () => {
    expect(compare(
      { "shop/views.py": 'from shop.models import Order\nclass OrderView(ListAPIView):\n    def get_queryset(self):\n        return Order.objects.filter(owner=self.request.user, open=True).select_related("customer").order_by("-id")\n' },
      {
        "modules/shop/views.py": "from . import services\nclass OrderView(ListAPIView):\n    def get_queryset(self) -> Any:\n        return services.orders_of(self.request.user)\n",
        "modules/shop/services.py": "from . import repositories\ndef orders_of(user):\n    return repositories.orders_of(user)\n",
        "modules/shop/repositories.py": 'from .models import Order\ndef orders_of(user):\n    return (\n        Order.objects.filter(owner=user, open=True)\n        .select_related("customer")\n        .order_by("-id")\n    )\n',
      },
    )).toEqual([]);
  });

  it("names a flag that changed on the way from a query to a function around it", () => {
    const before = { "a.py": "from .models import User\ndef first(email):\n    return User.objects.get_or_create(email=email, defaults={\"is_staff\": True})\n" };
    const after = (flag: string) => ({ "b.py": `from . import repositories\ndef first(email):\n    return repositories.ensure(email=email, defaults={"is_staff": ${flag}})\n`, "repositories.py": "from .models import User\ndef ensure(email, defaults):\n    return User.objects.get_or_create(email=email, defaults=defaults)\n" });
    expect(compare(before, after("True"))).toEqual([]);
    expect(compare(before, after("False"))).toEqual(["first: changed field: defaults.is_staff: True -> is_staff: False"]);
  });

  it("takes an attribute that became a method, or went to a base class, for what it was", () => {
    expect(one(
      "class A(ViewSet):\n    queryset = Order.objects.all()\n    page = 5\nclass B(ViewSet):\n    page = 5\n",
      "class Paged(ViewSet):\n    page = 5\nclass A(Paged):\n    def get_queryset(self):\n        return Order.objects.all()\nclass B(Paged):\n    pass\n",
    )).toEqual([]);
  });

  it("does not take a longer way to the same function for a change", () => {
    // shelf.fill() in a view whose own method is called shelf, and a query that got a function of its own.
    expect(compare(
      {
        "shop/views.py": "from shop.services import shelf\nclass StockView(ViewSet):\n    @action(detail=True)\n    def shelf(self, request):\n        shelf.fill(request.data)\n        return Response(1)\n",
        "shop/services/shelf.py": "def fill(data):\n    save(data, 12)\n",
        "shop/accounts.py": "from django.contrib.auth import get_user_model\nUser = get_user_model()\ndef first_owner(email):\n    user, created = User.objects.get_or_create(email=email)\n    return user\n",
      },
      {
        "modules/shop/views.py": "from . import services\nclass StockView(ViewSet):\n    @action(detail=True)\n    def shelf(self, request):\n        services.shelf.fill(request.data)\n        return Response(1)\n",
        "modules/shop/services.py": "from . import shelf\n",
        "modules/shop/shelf.py": "def fill(data):\n    save(data, 12)\n",
        "modules/users/services.py": "from . import repositories\ndef first_owner(email):\n    user, created = repositories.get_or_create(email=email)\n    return user\n",
        "modules/users/repositories.py": "from django.contrib.auth import get_user_model\nUser = get_user_model()\ndef get_or_create(email):\n    return User.objects.get_or_create(email=email)\n",
      },
    )).toEqual([]);
  });

  it.each<[string, string, string, string]>([
    ["who may ask, when another view has the same line", "class A(APIView):\n    permission_classes = [IsOwner]\n    x = 5\nclass B(APIView):\n    permission_classes = [IsOwner]\n    x = 6\n", "class A(APIView):\n    x = 5\nclass B(APIView):\n    permission_classes = [IsOwner]\n    x = 6\n", "gone field: permission_classes of A: [IsOwner]"],
    ["fields nobody may write, when another serializer has the same line", "class A(ModelSerializer):\n    class Meta:\n        read_only_fields = [\"id\"]\n        model = X\nclass B(ModelSerializer):\n    class Meta:\n        read_only_fields = [\"id\"]\n        model = Y\n", "class A(ModelSerializer):\n    class Meta:\n        model = X\nclass B(ModelSerializer):\n    class Meta:\n        read_only_fields = [\"id\"]\n        model = Y\n", "gone field: read_only_fields of A Meta"],
    ["a status that is set", "def close(order, note):\n    order.status = Order.Status.CLOSED\n    order.note = note\n    order.save()\n", "def close(order, note):\n    order.note = note\n    order.save()\n", "gone field: status: CLOSED"],
    ["another status", "def close(order):\n    order.status = Order.Status.CLOSED\n    order.save()\n", "def close(order):\n    order.status = Order.Status.OPEN\n    order.save()\n", "status: CLOSED -> status: OPEN"],
    ["a value that is set to what was given", "def close(order, note):\n    order.note = note\n    order.save()\n", "def close(order, note):\n    order.save()\n", "gone field: note"],
    ["a field of a new row", "from .models import Order\ndef place(user, price):\n    return Order(owner=user, price=price)\n", "from .models import Order\ndef place(user, price):\n    return Order(price=price)\n", "gone field: Order.owner"],
    ["what a list is sorted by", "def show(rows):\n    return sorted(rows, key=lambda row: row.made)\n", "def show(rows):\n    return sorted(rows)\n", "gone field: sorted.key"],
    ["a key of an answer", "def show(order):\n    return {\"id\": order.id, \"owner\": order.owner.name}\n", "def show(order):\n    return {\"id\": order.id}\n", "gone field: owner"],
    ["a chance that can be foretold", "import secrets\ndef code():\n    return secrets.choice(LETTERS)\n", "import random\ndef code():\n    return random.choice(LETTERS)\n", "gone call: secrets.choice()"],
    ["the same, imported by its name", "from secrets import choice\ndef code():\n    return choice(LETTERS)\n", "from random import choice\ndef code():\n    return choice(LETTERS)\n", "gone call: secrets.choice()"],
    ["a clock without a time zone", "from django.utils import timezone\ndef late(a):\n    a.end = timezone.now()\n", "from datetime import datetime\ndef late(a):\n    a.end = datetime.now()\n", "gone call: timezone.now()"],
    ["and for or", "def f(a, b):\n    if a > 1 and b > 2:\n        return 1\n", "def f(a, b):\n    if a > 1 or b > 2:\n        return 1\n", "(with and)"],
    ["not in for in", "def f(a, b):\n    if a in b:\n        return 1\n", "def f(a, b):\n    if a not in b:\n        return 1\n", "a in b -> a not in b"],
    ["is not None for a plain test", "def f(a):\n    if a is not None:\n        go(a)\ndef go(a): save(a)\n", "def f(a):\n    if a:\n        go(a)\ndef go(a): save(a)\n", "a is not None"],
    ["a condition of a comprehension", "def f(rows):\n    return [r.id for r in rows if r.open]\n", "def f(rows):\n    return [r.id for r in rows]\n", "gone condition: r.open"],
    ["a caught exception", "def f(a):\n    try:\n        go(a)\n    except KeyError:\n        return None\ndef go(a): save(a)\n", "def f(a):\n    try:\n        go(a)\n    except Exception:\n        return None\ndef go(a): save(a)\n", "gone condition: except KeyError"],
    ["the order of two steps", "import m\ndef f(a):\n    m.charge(a)\n    m.send(a)\n    if a.x: return 3\n", "import m\ndef f(a):\n    m.send(a)\n    m.charge(a)\n    if a.x: return 3\n", "charge() before send() -> send() before charge()"],
    ["a guard that no longer stops", "def f(a):\n    if a.closed:\n        raise Gone('x')\n    go(a)\ndef go(a): save(a)\n", "def f(a):\n    if a.closed:\n        note('x')\n    go(a)\ndef go(a): save(a)\n", "(then stops) -> a.closed (then goes on)"],
    ["a limit that was not there", "class A(APIView):\n    x = 5\n", "class A(APIView):\n    x = 5\n    throttle_classes = [Slow]\n", "new field: throttle_classes: [Slow]"],
    ["a mixin that keeps strangers out", "from .auth import OwnerOnly\nclass OrderView(OwnerOnly, APIView):\n    x = 5\n", "class OrderView(APIView):\n    x = 5\n", "gone call: OwnerOnly()"],
    ["a condition of a Q", "def f(a):\n    return a.filter(Q(owner=1) | Q(public=True))\n", "def f(a):\n    return a.filter(Q(owner=1) | Q(public=False))\n", "Q.public: True -> Q.public: False"],
    ["an on_delete", "class A(Model):\n    b = ForeignKey(B, on_delete=models.CASCADE)\n    c = 1\n", "class A(Model):\n    b = ForeignKey(B, on_delete=models.PROTECT)\n    c = 1\n", "on_delete: CASCADE -> on_delete: PROTECT"],
    ["a value of a choice", "def f(a):\n    return Order.objects.filter(status=Status.OPEN)\n", "def f(a):\n    return Order.objects.filter(status=Status.CLOSED)\n", "filter.status: OPEN -> filter.status: CLOSED"],
    ["a default value", "def f(a, days=30):\n    return a + days\n", "def f(a, days=90):\n    return a + days\n", "days: 30 -> days: 90"],
    ["a signal that is not connected any more", "@receiver(post_save, sender=Order)\ndef mail(sender, **k):\n    send('x', 4)\n", "def mail(sender, **k):\n    send('x', 4)\n", "@receiver"],
  ])("names %s", (_name, before, after, expected) => {
    const found = one(before, after);
    expect(found.length).toBeGreaterThan(0);
    expect(found.join("\n")).toContain(expected);
  });
});
