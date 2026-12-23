/**
 * RITAGLIO · website hero, for Angular.
 *
 * The hero itself (markup, CSS, the stop-motion clock, events, cleanup) is
 * ritaglio-core.ts beside this file, shared with every framework Praxis
 * generates. This standalone component mounts the core into its own element
 * and hands it every input change.
 *
 *   <praxis-ritaglio />
 *   <praxis-ritaglio line1="made by" line2="Hand" accent="#f5c63c" [fps]="8" (ctaPress)="onCta()" />
 *
 * Inputs: see ritaglio-core.ts (brand, tag, line1, line2, lede, cta, accent,
 * fps, pool, swimmer, floater, diver, ball, ring, umbrella, lido, market,
 * parade, sound); the button emits (ctaPress).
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
import { mount, type Hero, type Props } from "./ritaglio-core";

@Component({
  selector: "praxis-ritaglio",
  template: "",
  styles: [":host { display: block; }"],
})
export class Ritaglio implements AfterViewInit, OnChanges, OnDestroy {
  @Input() brand?: string;
  @Input() tag?: string;
  @Input() line1?: string;
  @Input() line2?: string;
  @Input() lede?: string;
  @Input() cta?: string;
  @Input() accent?: string;
  @Input() fps?: number;
  @Input() pool?: string;
  @Input() swimmer?: string;
  @Input() floater?: string;
  @Input() diver?: string;
  @Input() ball?: string;
  @Input() ring?: string;
  @Input() umbrella?: string;
  @Input() lido?: string;
  @Input() market?: string;
  @Input() parade?: string;
  @Input() sound?: boolean;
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
      tag: this.tag,
      line1: this.line1,
      line2: this.line2,
      lede: this.lede,
      cta: this.cta,
      accent: this.accent,
      fps: this.fps,
      pool: this.pool,
      swimmer: this.swimmer,
      floater: this.floater,
      diver: this.diver,
      ball: this.ball,
      ring: this.ring,
      umbrella: this.umbrella,
      lido: this.lido,
      market: this.market,
      parade: this.parade,
      sound: this.sound,
      onCta: () => this.ctaPress.emit(),
    };
  }
}
