/**
 * APOGEE · website hero, for Angular.
 *
 * The hero itself (markup, CSS, the planet, the moons, the self-play, events,
 * cleanup) is apogee-core.ts beside this file, shared with every framework
 * Praxis generates. This standalone component mounts the core into its own
 * element and hands it every input change.
 *
 *   <praxis-apogee />
 *   <praxis-apogee glow="#9fd8ff" [turn]="40" cta="SUBSCRIBE" (subscribe)="save($event)" />
 *
 * Inputs: see apogee-core.ts (brand, line1, line2, cta, readers, glow, turn,
 * sky, flat, planet, ridge, stars, mistA, mistB, grain, sound); a sent email
 * emits (subscribe) with the address.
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
import { mount, type Hero, type Props } from "./apogee-core";

@Component({
  selector: "praxis-apogee",
  template: "",
  styles: [":host { display: block; }"],
})
export class Apogee implements AfterViewInit, OnChanges, OnDestroy {
  @Input() brand?: string;
  @Input() line1?: string;
  @Input() line2?: string;
  @Input() cta?: string;
  @Input() readers?: number;
  @Input() glow?: string;
  @Input() turn?: number;
  @Input() sky?: string;
  @Input() flat?: string;
  @Input() planet?: string;
  @Input() ridge?: string;
  @Input() stars?: string;
  @Input() mistA?: string;
  @Input() mistB?: string;
  @Input() grain?: string;
  @Input() sound?: boolean;
  @Output() readonly subscribe = new EventEmitter<string>();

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
      line1: this.line1,
      line2: this.line2,
      cta: this.cta,
      readers: this.readers,
      glow: this.glow,
      turn: this.turn,
      sky: this.sky,
      flat: this.flat,
      planet: this.planet,
      ridge: this.ridge,
      stars: this.stars,
      mistA: this.mistA,
      mistB: this.mistB,
      grain: this.grain,
      sound: this.sound,
      onSubscribe: (email) => this.subscribe.emit(email),
    };
  }
}
