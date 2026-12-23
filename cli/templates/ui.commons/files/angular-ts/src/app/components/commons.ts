/**
 * COMMONS · website hero, for Angular.
 *
 * The hero itself (markup, CSS, the lawn and everything moving on it, events,
 * cleanup) is commons-core.ts beside this file, shared with every framework
 * Praxis generates. This standalone component mounts the core into its own
 * element and hands it every input change.
 *
 *   <praxis-commons />
 *   <praxis-commons lawn="#6fb35a" [pace]="1.3" (search)="onSearch($event)" />
 *
 * Inputs: see commons-core.ts (brand, title, lede, cta, chip, search, park,
 * people, shade, lawn, pace, the twelve cut-outs, sound); the button emits
 * (cta) and the search emits (search) with its text.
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
import { mount, type Hero, type Props } from "./commons-core";

@Component({
  selector: "praxis-commons",
  template: "",
  styles: [":host { display: block; }"],
})
export class Commons implements AfterViewInit, OnChanges, OnDestroy {
  @Input() brand?: string;
  @Input() title?: string;
  @Input() lede?: string;
  @Input() cta?: string;
  @Input() chip?: string;
  @Input() search?: string;
  @Input() park?: string;
  @Input() people?: number;
  @Input() shade?: string;
  @Input() lawn?: string;
  @Input() pace?: number;
  @Input() reader?: string;
  @Input() sleeper?: string;
  @Input() eater?: string;
  @Input() cyclist?: string;
  @Input() bike?: string;
  @Input() dog?: string;
  @Input() playera?: string;
  @Input() playerb?: string;
  @Input() flyer?: string;
  @Input() child?: string;
  @Input() cards?: string;
  @Input() sunbather?: string;
  @Input() sound?: boolean;
  @Output() readonly ctaPress = new EventEmitter<void>();
  @Output() readonly searchSend = new EventEmitter<string>();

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
      title: this.title,
      lede: this.lede,
      cta: this.cta,
      chip: this.chip,
      search: this.search,
      park: this.park,
      people: this.people,
      shade: this.shade,
      lawn: this.lawn,
      pace: this.pace,
      reader: this.reader,
      sleeper: this.sleeper,
      eater: this.eater,
      cyclist: this.cyclist,
      bike: this.bike,
      dog: this.dog,
      playera: this.playera,
      playerb: this.playerb,
      flyer: this.flyer,
      child: this.child,
      cards: this.cards,
      sunbather: this.sunbather,
      sound: this.sound,
      onCta: () => this.ctaPress.emit(),
      onSearch: (text) => this.searchSend.emit(text),
    };
  }
}
