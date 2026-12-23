/**
 * VESPER · website hero, for Angular.
 *
 * The hero itself (markup, CSS, the floating tiles, events, cleanup) is
 * vesper-core.ts beside this file, shared with every framework Praxis
 * generates. This standalone component mounts the core into its own element
 * and hands it every input change.
 *
 *   <praxis-vesper />
 *   <praxis-vesper line="Your day, read for you." light="#2f6bff" [depth]="1.4" (ctaClick)="onCta()" />
 *
 * Inputs: see vesper-core.ts (brand, line, cta, figure, light, depth, sound);
 * the white button emits (ctaClick).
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
import { mount, type Hero, type Props } from "./vesper-core";

@Component({
  selector: "praxis-vesper",
  template: "",
  styles: [":host { display: block; }"],
})
export class Vesper implements AfterViewInit, OnChanges, OnDestroy {
  @Input() brand?: string;
  @Input() line?: string;
  @Input() cta?: string;
  @Input() figure?: string;
  @Input() light?: string;
  @Input() depth?: number;
  @Input() sound?: boolean;
  @Output() readonly ctaClick = new EventEmitter<void>();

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
      line: this.line,
      cta: this.cta,
      figure: this.figure,
      light: this.light,
      depth: this.depth,
      sound: this.sound,
      onCta: () => this.ctaClick.emit(),
    };
  }
}
