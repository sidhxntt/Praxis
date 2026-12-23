/**
 * SOLÈNE · website hero, for Angular.
 *
 * The hero itself (markup, CSS, the living room of light and water, events,
 * cleanup) is solene-core.ts beside this file, shared with every framework
 * Praxis generates. This standalone component mounts the core into its own
 * element and hands it every input change.
 *
 *   <praxis-solene />
 *   <praxis-solene word="thermes" light="#ffd9c7" [pace]="2.2" (ctaPress)="openBooking()" />
 *
 * Inputs: see solene-core.ts (mark, word, statement, cta, nav, water, hours,
 * photo, light, pace, autoplay, sound); the button emits (ctaPress).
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
import { mount, type Hero, type Props } from "./solene-core";

@Component({
  selector: "praxis-solene",
  template: "",
  styles: [":host { display: block; }"],
})
export class Solene implements AfterViewInit, OnChanges, OnDestroy {
  @Input() mark?: string;
  @Input() word?: string;
  @Input() statement?: string;
  @Input() cta?: string;
  @Input() nav?: string[];
  @Input() water?: string;
  @Input() hours?: [string, string];
  @Input() photo?: string;
  @Input() light?: string;
  @Input() pace?: number;
  @Input() autoplay?: boolean;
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
      mark: this.mark,
      word: this.word,
      statement: this.statement,
      cta: this.cta,
      nav: this.nav,
      water: this.water,
      hours: this.hours,
      photo: this.photo,
      light: this.light,
      pace: this.pace,
      autoplay: this.autoplay,
      sound: this.sound,
      onCta: () => this.ctaPress.emit(),
    };
  }
}
