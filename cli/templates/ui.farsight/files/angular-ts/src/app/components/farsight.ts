/**
 * FARSIGHT · website hero, for Angular.
 *
 * The hero itself (markup, CSS, the 3D ring, events, cleanup) is
 * farsight-core.ts beside this file, shared with every framework Praxis
 * generates. This standalone component mounts the core into its own element
 * and hands it every input change.
 *
 *   <praxis-farsight />
 *   <praxis-farsight [pace]="1.4" [glow]="1.2" (ctaPress)="subscribe()" (open)="go($event.slug)" />
 *
 * Inputs: see farsight-core.ts (brand, cta, places, pace, glow, turn, sound);
 * the nav button emits (ctaPress) (an input is already named cta), pressing
 * the middle card emits (open) with the place.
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
import { mount, type Hero, type Place, type Props } from "./farsight-core";

@Component({
  selector: "praxis-farsight",
  template: "",
  styles: [":host { display: block; }"],
})
export class Farsight implements AfterViewInit, OnChanges, OnDestroy {
  @Input() brand?: string;
  @Input() cta?: string;
  @Input() places?: Place[];
  @Input() pace?: number;
  @Input() glow?: number;
  @Input() turn?: number;
  @Input() sound?: boolean;
  @Output() readonly ctaPress = new EventEmitter<void>();
  @Output() readonly open = new EventEmitter<Place>();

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
      places: this.places,
      pace: this.pace,
      glow: this.glow,
      turn: this.turn,
      sound: this.sound,
      onCta: () => this.ctaPress.emit(),
      onOpen: (place) => this.open.emit(place),
    };
  }
}
