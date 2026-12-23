/**
 * QUANTA · website hero, for Angular.
 *
 * The hero itself (markup, CSS, the particle ring, the live console, events,
 * cleanup) is quanta-core.ts beside this file, shared with every framework
 * Praxis generates. This standalone component mounts the core into its own
 * element and hands it every input change.
 *
 *   <praxis-quanta />
 *   <praxis-quanta model="Quanta 3 Mini" [tps]="2400" tone="#0a7d4b" accent="#ffe14a" (ctaClick)="onCta()" />
 *
 * Inputs: see quanta-core.ts (brand, model, tps, tone, accent, ask, cta,
 * sound); the main button emits (ctaClick).
 */
import {
  AfterViewInit,
  Component,
  ElementRef,
  EventEmitter,
  inject,
  Input,
  OnChanges,
  OnDestroy,
  Output,
} from "@angular/core";
import { mount, type Hero, type Props } from "./quanta-core";

@Component({
  selector: "praxis-quanta",
  template: "",
  styles: [":host { display: block; }"],
})
export class Quanta implements AfterViewInit, OnChanges, OnDestroy {
  @Input() brand?: string;
  @Input() model?: string;
  @Input() tps?: number;
  @Input() tone?: string;
  @Input() accent?: string;
  @Input() ask?: number;
  @Input() cta?: string;
  @Input() sound?: boolean;
  @Output() readonly ctaClick = new EventEmitter<void>();

  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private hero?: Hero;

  ngAfterViewInit(): void {
    this.hero = mount(this.host.nativeElement, this.props());
  }

  ngOnChanges(): void {
    this.hero?.update(this.props());
  }

  ngOnDestroy(): void {
    this.hero?.destroy();
    this.hero = undefined;
  }

  private props(): Props {
    return {
      brand: this.brand,
      model: this.model,
      tps: this.tps,
      tone: this.tone,
      accent: this.accent,
      ask: this.ask,
      cta: this.cta,
      sound: this.sound,
      onCta: () => this.ctaClick.emit(),
    };
  }
}
