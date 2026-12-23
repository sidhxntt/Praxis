/**
 * SLATE · website hero, for Angular.
 *
 * The hero itself (markup, CSS, the camera, the walk, events, cleanup) is
 * slate-core.ts beside this file, shared with every framework Praxis
 * generates. This standalone component mounts the core into its own element
 * and hands it every input change.
 *
 *   <praxis-slate />
 *   <praxis-slate word="FJELL" [weather]="1.5" (action)="openBrief()" />
 *
 * Inputs: see slate-core.ts (brand, word, script, cta, house, sky, clouds,
 * tone, weather, rain, autoplay, sound). The action at the top right emits
 * (action): `cta` is already the input that holds its label.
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
import { mount, type Hero, type Props } from "./slate-core";

@Component({
  selector: "praxis-slate",
  template: "",
  styles: [":host { display: block; }"],
})
export class Slate implements AfterViewInit, OnChanges, OnDestroy {
  @Input() brand?: string;
  @Input() word?: string;
  @Input() script?: string;
  @Input() cta?: string;
  @Input() house?: string;
  @Input() sky?: string;
  @Input() clouds?: string;
  @Input() tone?: string;
  @Input() weather?: number;
  @Input() rain?: boolean;
  @Input() autoplay?: boolean;
  @Input() sound?: boolean;
  @Output() readonly action = new EventEmitter<void>();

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
      word: this.word,
      script: this.script,
      cta: this.cta,
      house: this.house,
      sky: this.sky,
      clouds: this.clouds,
      tone: this.tone,
      weather: this.weather,
      rain: this.rain,
      autoplay: this.autoplay,
      sound: this.sound,
      onCta: () => this.action.emit(),
    };
  }
}
