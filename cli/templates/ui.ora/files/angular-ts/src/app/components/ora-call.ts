/**
 * ORA · website hero (AI voice receptionist), for Angular.
 *
 * The hero itself (markup, CSS, the WebGL glass ball, events, cleanup) is
 * ora-core.ts beside this file, shared with every framework Praxis
 * generates. This standalone component mounts the core into its own element
 * and hands it every input change.
 *
 *   <praxis-ora-call />
 *   <praxis-ora-call accent="#ff5a4e" [drift]="1.4" (ctaPress)="onCta()" />
 *
 * Inputs: see ora-core.ts (brand, cta, ground, accent, drift, orb, sound);
 * "Hear it answer" emits (ctaPress); the name differs from the `cta` input.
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
import { mount, type Hero, type Props } from "./ora-core";

@Component({
  selector: "praxis-ora-call",
  template: "",
  styles: [":host { display: block; }"],
})
export class OraCall implements AfterViewInit, OnChanges, OnDestroy {
  @Input() brand?: string;
  @Input() cta?: string;
  @Input() ground?: string;
  @Input() accent?: string;
  @Input() drift?: number;
  @Input() orb?: string;
  @Input() sound?: boolean;
  // The main button's callback; named like the brief's onCta prop, without the "on".
  @Output() readonly ctaPress = new EventEmitter<void>();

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
      cta: this.cta,
      ground: this.ground,
      accent: this.accent,
      drift: this.drift,
      orb: this.orb,
      sound: this.sound,
      onCta: () => this.ctaPress.emit(),
    };
  }
}
