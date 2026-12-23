/**
 * ALPINA · website hero, for Angular.
 *
 * The hero itself (markup, CSS, the WebGL valley, the train, the booking pill,
 * events, cleanup) is alpina-core.ts beside this file, shared with every
 * framework Praxis generates. This standalone component mounts the core into
 * its own element and hands it every input change.
 *
 *   <praxis-alpina />
 *   <praxis-alpina [speed]="1.4" accent="#1f5fae" cta="See the cabins" (book)="onBook($event)" />
 *
 * Inputs: see alpina-core.ts (brand, cta, accent, speed, plate, train, fg,
 * masks, sound); "Book" emits (book) with the chosen departure ({ date, fare }).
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
import { mount, type Booking, type Hero, type Props } from "./alpina-core";

@Component({
  selector: "praxis-alpina",
  template: "",
  styles: [":host { display: block; }"],
})
export class Alpina implements AfterViewInit, OnChanges, OnDestroy {
  @Input() brand?: string;
  @Input() cta?: string;
  @Input() accent?: string;
  @Input() speed?: number;
  @Input() plate?: string;
  @Input() train?: string;
  @Input() fg?: string;
  @Input() masks?: string;
  @Input() sound?: boolean;
  @Output() readonly book = new EventEmitter<Booking>();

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
      accent: this.accent,
      speed: this.speed,
      plate: this.plate,
      train: this.train,
      fg: this.fg,
      masks: this.masks,
      sound: this.sound,
      onBook: (d) => this.book.emit(d),
    };
  }
}
