/**
 * NOCTURNE · website hero, for Angular.
 *
 * The hero itself (markup, CSS, the loop, events, cleanup) is
 * nocturne-core.ts beside this file, shared with every framework Praxis
 * generates. This standalone component mounts the core into its own element
 * and hands it every input change.
 *
 *   <praxis-nocturne />
 *   <praxis-nocturne accent="#9fd4ff" [pace]="6" (play)="open($event)" />
 *
 * Inputs: see nocturne-core.ts (brand, accent, pace, haze, salt, sisters,
 * tide, north, sound); "Play film" emits (play) with the film's title.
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
import { mount, type Hero, type Props } from "./nocturne-core";

@Component({
  selector: "praxis-nocturne",
  template: "",
  styles: [":host { display: block; }"],
})
export class Nocturne implements AfterViewInit, OnChanges, OnDestroy {
  @Input() brand?: string;
  @Input() accent?: string;
  @Input() pace?: number;
  @Input() haze?: number;
  @Input() salt?: string;
  @Input() sisters?: string;
  @Input() tide?: string;
  @Input() north?: string;
  @Input() sound?: boolean;
  @Output() readonly play = new EventEmitter<string>();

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
      accent: this.accent,
      pace: this.pace,
      haze: this.haze,
      salt: this.salt,
      sisters: this.sisters,
      tide: this.tide,
      north: this.north,
      sound: this.sound,
      onPlay: (title) => this.play.emit(title),
    };
  }
}
