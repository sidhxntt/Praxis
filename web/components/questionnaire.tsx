"use client";

import { useState } from "react";
import { IconArrowLeft, IconCheck, IconCopy, IconRefresh } from "@tabler/icons-react";
import { products, type ProductKey } from "@/lib/products";
import {
  capabilityLabel,
  chosenCapabilities,
  hasBackend,
  impliedBy,
  infrastructureNotes,
  isServerless,
  questionnaireCommand,
  questionnaireSteps,
  resolvedCapabilities,
  type Answers,
  type Choice,
  type Step,
} from "@/lib/questionnaire";

function labelsFor(step: Step, value: string | string[] | undefined): string {
  const values = value === undefined ? [] : Array.isArray(value) ? value : [value];
  if (values.length === 0) return "None";
  return values.map((item) => step.choices.find((choice) => choice.value === item)?.label ?? item).join(", ");
}

export function Questionnaire({ product }: { product: ProductKey }) {
  const content = products[product];
  const [answers, setAnswers] = useState<Answers>({});
  const [stepIndex, setStepIndex] = useState(0);
  const [draft, setDraft] = useState<Record<string, string[]>>({});
  const [copied, setCopied] = useState(false);

  const steps = questionnaireSteps(answers);
  const complete = stepIndex >= steps.length;
  const step = steps[Math.min(stepIndex, steps.length - 1)];

  /** Records an answer. A changed answer clears the later ones, which may no longer be valid. */
  const answer = (id: string, value: string | string[]) => {
    setAnswers((current) => {
      if (JSON.stringify(current[id]) === JSON.stringify(value)) return current;
      const order = questionnaireSteps(current).map((item) => item.id);
      const index = order.indexOf(id);
      const next: Answers = {};
      for (const [key, existing] of Object.entries(current)) {
        const position = order.indexOf(key);
        if (position !== -1 && position < index) next[key] = existing;
      }
      next[id] = value;
      return next;
    });
    setDraft({});
    setStepIndex(steps.findIndex((item) => item.id === id) + 1);
  };

  const choose = (choice: Choice) => {
    if (choice.disabled) return;
    answer(step.id, choice.value);
  };

  const selected = (current: Step): string[] => {
    if (draft[current.id]) return draft[current.id];
    const existing = answers[current.id];
    if (existing !== undefined) return Array.isArray(existing) ? existing : [existing];
    return current.preselected ?? [];
  };

  const toggle = (choice: Choice) => {
    if (choice.disabled || step.locked?.includes(choice.value)) return;
    const current = selected(step);
    setDraft((drafts) => ({
      ...drafts,
      [step.id]: current.includes(choice.value)
        ? current.filter((value) => value !== choice.value)
        : step.choices.map((item) => item.value).filter((value) => value === choice.value || current.includes(value)),
    }));
  };

  const continueMultiple = () => answer(step.id, selected(step));

  const back = () => setStepIndex((current) => Math.max(0, Math.min(current, steps.length) - 1));
  const reset = () => {
    setAnswers({});
    setDraft({});
    setStepIndex(0);
  };

  const command = questionnaireCommand(answers).join(" ");
  const copy = () =>
    void navigator.clipboard?.writeText(command).then(
      () => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1600);
      },
      () => {},
    );

  // What the capabilities chosen so far (including this step's draft) add.
  const backend = hasBackend(answers);
  const withDraft: Answers = { ...answers, ...(step?.multiple && !complete ? { [step.id]: selected(step) } : {}) };
  const platform = isServerless(answers) && typeof answers.platform === "string" ? answers.platform : undefined;
  const added = backend ? impliedBy(chosenCapabilities(withDraft), platform) : [];
  const capabilityStep = step?.id.startsWith("capabilities:") ?? false;
  const scroll = step.id === "ui" || step.multiple;

  return (
    <section id="try" className="scroll-mt-24 border-y border-ink/[0.07] bg-surface">
      <div className="mx-auto grid max-w-[1200px] gap-12 px-5 py-24 md:px-11 md:py-32 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
        <div className="lg:sticky lg:top-28 lg:self-start">
          <p className="eyebrow">{content.previewTitle}</p>
          <h2 className="display mt-5 text-[min(56px,10vw)]">
            {content.tryTitle[0]} <em>{content.tryTitle[1]}</em>
          </h2>
          <p className="mt-6 max-w-[440px] text-[16px] leading-[1.5] text-ink/65">{content.tryIntro}</p>
          <p className="mt-8 font-mono text-[13px] text-ink/50">
            <span className="text-brand">$</span> {content.command}
          </p>
        </div>

        <div className="min-w-0 overflow-hidden rounded-[28px] bg-paper shadow-[inset_0_0_0_1px_rgba(var(--line),0.07)]">
          <div className="flex items-center gap-3 border-b border-ink/[0.07] bg-surface/70 px-5 py-4 text-[14px]">
            {stepIndex > 0 && (
              <button
                type="button"
                onClick={back}
                aria-label="Previous question"
                className="-ml-1 rounded-full p-1.5 text-ink/50 transition hover:bg-paper hover:text-ink focus-visible:outline-2 focus-visible:outline-brand"
              >
                <IconArrowLeft size={17} />
              </button>
            )}
            <span className="font-medium" aria-live="polite">
              {complete ? "Your Praxis command is ready" : step.question}
            </span>
            <span className="ml-auto font-mono text-[11px] text-ink/40">
              {Math.min(stepIndex + 1, steps.length)} / {steps.length}
            </span>
          </div>
          <div className="flex gap-1 px-5 pt-4" aria-hidden="true">
            {steps.map((item, index) => (
              <div
                key={item.id}
                className={`h-1 flex-1 rounded-full transition-colors ${
                  index < stepIndex || complete ? "bg-brand" : index === stepIndex ? "bg-brand/35" : "bg-ink/[0.08]"
                }`}
              />
            ))}
          </div>

          <div className="p-5">
            {!complete && step.note && <p className="mb-3 text-[13px] leading-[1.45] text-ink/55">{step.note}</p>}
            {!complete ? (
              <div key={step.id} className={`grid gap-2 sm:grid-cols-2 ${scroll ? "max-h-[430px] overflow-y-auto pr-1" : ""}`}>
                {step.choices.map((choice, index) => {
                  const isOn = step.multiple && selected(step).includes(choice.value);
                  return (
                    <button
                      type="button"
                      key={choice.value}
                      onClick={() => (step.multiple ? toggle(choice) : choose(choice))}
                      aria-pressed={step.multiple ? isOn : undefined}
                      aria-disabled={choice.disabled ? true : undefined}
                      className={`group flex min-h-[88px] items-start gap-3.5 rounded-[18px] p-4 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${
                        choice.disabled
                          ? "cursor-not-allowed bg-surface/50 shadow-[inset_0_0_0_1px_rgba(var(--line),0.05)]"
                          : isOn
                            ? "bg-surface shadow-[inset_0_0_0_1.5px_var(--brand)]"
                            : "bg-surface shadow-[inset_0_0_0_1px_rgba(var(--line),0.07)] hover:-translate-y-px hover:shadow-[0_12px_24px_-18px_rgba(11,22,48,0.4),inset_0_0_0_1px_rgba(var(--line),0.12)]"
                      }`}
                    >
                      <span
                        className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-mono text-[11px] ${
                          isOn ? "bg-brand text-white" : "bg-paper text-ink/45 group-hover:text-brand"
                        }`}
                      >
                        {isOn ? <IconCheck size={14} /> : String(index + 1).padStart(2, "0")}
                      </span>
                      <span className={choice.disabled ? "opacity-55" : undefined}>
                        <span className="flex flex-wrap items-center gap-2 text-[15px] font-medium tracking-[-0.01em]">
                          {choice.label}
                          {choice.isDefault && (
                            <span className="rounded-full bg-paper px-2 py-0.5 font-mono text-[10.5px] font-normal text-ink/50">recommended</span>
                          )}
                          {step.locked?.includes(choice.value) && (
                            <span className="rounded-full bg-paper px-2 py-0.5 font-mono text-[10.5px] font-normal text-ink/50">always</span>
                          )}
                        </span>
                        <span className="mt-1 block text-[13.5px] leading-[1.45] text-ink/55">
                          {choice.disabled ?? choice.description}
                        </span>
                      </span>
                    </button>
                  );
                })}
                {step.multiple && (
                  <div className="sticky bottom-0 col-span-full mt-1 flex flex-col gap-2 rounded-[18px] bg-surface/95 p-3 shadow-[inset_0_0_0_1px_rgba(var(--line),0.07)] backdrop-blur">
                    {capabilityStep && added.length > 0 && (
                      <p className="pl-1 text-[12.5px] leading-[1.45] text-ink/60">
                        Also added:{" "}
                        {added.map((item) => `${capabilityLabel(item.capability)} (by ${capabilityLabel(item.by)})`).join(", ")}
                      </p>
                    )}
                    <div className="flex items-center justify-between">
                      <span className="pl-1 text-[12.5px] text-ink/50">
                        {selected(step).length} selected{step.locked?.length ? "" : step.preselected?.length ? " · the builder pre-ticks the recommended ones" : " · optional"}
                      </span>
                      <button type="button" onClick={continueMultiple} className="pill pill-brand !px-5 !py-2.5 !text-[14px]">
                        Continue
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div>
                <dl className="grid gap-2 sm:grid-cols-2">
                  {steps.map((item) => (
                    <div key={item.id} className="flex items-start gap-3 rounded-[16px] bg-surface p-3.5 shadow-[inset_0_0_0_1px_rgba(var(--line),0.07)]">
                      <IconCheck size={16} className="mt-0.5 shrink-0 text-brand" />
                      <div className="min-w-0">
                        <dt className="text-[11px] font-medium text-ink/45">{item.question}</dt>
                        <dd className="text-[14px]">{labelsFor(item, answers[item.id])}</dd>
                      </div>
                    </div>
                  ))}
                </dl>
                {backend && (
                  <div className="mt-3 rounded-[16px] bg-surface p-4 text-[13.5px] leading-[1.5] text-ink/65 shadow-[inset_0_0_0_1px_rgba(var(--line),0.07)]">
                    <p>
                      <span className="font-medium text-ink">Resolved capabilities: </span>
                      {resolvedCapabilities(answers).map(capabilityLabel).join(", ") || "none (the production baseline only)"}
                    </p>
                    {added.length > 0 && (
                      <p className="mt-1">
                        <span className="font-medium text-ink">Added by implication: </span>
                        {added.map((item) => `${capabilityLabel(item.capability)} (by ${capabilityLabel(item.by)})`).join(", ")}
                      </p>
                    )}
                    {infrastructureNotes(answers).map((note) => (
                      <p key={note} className="mt-1">
                        {note}
                      </p>
                    ))}
                  </div>
                )}
                <div className="on-brand mt-4 flex flex-col gap-3 rounded-[18px] bg-brand-deep p-4">
                  <code className="break-words font-mono text-[13px] leading-[1.6] text-white">
                    <span className="text-brand-soft">$</span> {command}
                  </code>
                  <div className="flex items-center justify-between gap-3">
                    <button type="button" onClick={copy} className="flex items-center gap-2 text-[13px] text-white/70 transition hover:text-white">
                      <IconCopy size={15} />
                      <span aria-live="polite">{copied ? "Copied" : "Copy command"}</span>
                    </button>
                    <button type="button" onClick={reset} className="flex items-center gap-2 text-[13px] text-white/70 transition hover:text-white">
                      <IconRefresh size={15} />
                      Start again
                    </button>
                  </div>
                </div>
                <p className="mt-3 text-[12.5px] leading-[1.45] text-ink/50">
                  Runs without prompts. Add <code className="font-mono">--dry-run</code> to list the files first.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
