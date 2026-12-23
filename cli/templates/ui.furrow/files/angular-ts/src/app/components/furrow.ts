/**
 * FURROW · website hero, for Angular.
 *
 * The hero itself (markup, CSS, the sweep, events, cleanup) is
 * furrow-core.ts beside this file, shared with every framework Praxis
 * generates. This standalone component mounts the core into its own element
 * and hands it every input change.
 *
 *   <praxis-furrow />
 *   <praxis-furrow accent="#9be7ff" [pace]="8" (ctaClick)="openDemo()" (plan)="onPlan($event)" />
 *
 * Inputs: see furrow-core.ts (brand, headline, line, cta, photo, accent,
 * pace, zones, autoplay, sound); the primary button emits (ctaClick), a
 * planned fix emits (plan) with the zone's name.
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
import { mount, type FurrowZone, type Hero, type Props } from "./furrow-core";

@Component({
  selector: "praxis-furrow",
  template: "",
  styles: [":host { display: block; }"],
})
export class Furrow implements AfterViewInit, OnChanges, OnDestroy {
  @Input() brand?: string;
  @Input() headline?: string;
  @Input() line?: string;
  @Input() cta?: string;
  @Input() photo?: string;
  @Input() accent?: string;
  @Input() pace?: number;
  @Input() zones?: FurrowZone[];
  @Input() autoplay?: boolean;
  @Input() sound?: boolean;
  @Output() readonly ctaClick = new EventEmitter<void>();
  @Output() readonly plan = new EventEmitter<string>();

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
      headline: this.headline,
      line: this.line,
      cta: this.cta,
      photo: this.photo,
      accent: this.accent,
      pace: this.pace,
      zones: this.zones,
      autoplay: this.autoplay,
      sound: this.sound,
      onCta: () => this.ctaClick.emit(),
      onPlan: (zone) => this.plan.emit(zone),
    };
  }
}
