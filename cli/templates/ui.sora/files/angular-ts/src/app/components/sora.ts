/**
 * SORA · website hero, for Angular.
 *
 * The hero itself (markup, CSS, the WebGL tile field and card, events,
 * cleanup) is sora-core.ts beside this file, shared with every framework
 * Praxis generates. This standalone component mounts the core into its own
 * element and hands it every input change.
 *
 *   <praxis-sora />
 *   <praxis-sora tone="#0e8a63" [waves]="1.4" cta="Open an account" (ctaPress)="onCta()" />
 *
 * Inputs: see sora-core.ts (brand, cta, tone, waves, last4, sound); the main
 * button emits (ctaPress), named apart from the `cta` text input.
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
import { mount, type Hero, type Props } from "./sora-core";

@Component({
  selector: "praxis-sora",
  template: "",
  styles: [":host { display: block; }"],
})
export class Sora implements AfterViewInit, OnChanges, OnDestroy {
  @Input() brand?: string;
  @Input() cta?: string;
  @Input() tone?: string;
  @Input() waves?: number;
  @Input() last4?: string;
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
      cta: this.cta,
      tone: this.tone,
      waves: this.waves,
      last4: this.last4,
      sound: this.sound,
      onCta: () => this.ctaPress.emit(),
    };
  }
}
