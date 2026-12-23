/**
 * LIMELIGHT · website hero, for Angular.
 *
 * The hero itself (markup, CSS, the WebGL2 light, events, cleanup) is
 * limelight-core.ts beside this file, shared with every framework Praxis
 * generates. This standalone component mounts the core into its own element
 * and hands it every input change.
 *
 *   <praxis-limelight />
 *   <praxis-limelight word="NOTICED" tone="#fb8b1e" [light]="1.3" (ctaPress)="onCta()" />
 *
 * Inputs: see limelight-core.ts (brand, word, cta, tone, light, portrait,
 * faces, sound); the nav button emits (ctaPress): "cta" is the button text input.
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
import { mount, type Hero, type Props } from "./limelight-core";

@Component({
  selector: "praxis-limelight",
  template: "",
  styles: [":host { display: block; }"],
})
export class Limelight implements AfterViewInit, OnChanges, OnDestroy {
  @Input() brand?: string;
  @Input() word?: string;
  @Input() cta?: string;
  @Input() tone?: string;
  @Input() light?: number;
  @Input() portrait?: string;
  @Input() faces?: string;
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
      word: this.word,
      cta: this.cta,
      tone: this.tone,
      light: this.light,
      portrait: this.portrait,
      faces: this.faces,
      sound: this.sound,
      onCta: () => this.ctaPress.emit(),
    };
  }
}
