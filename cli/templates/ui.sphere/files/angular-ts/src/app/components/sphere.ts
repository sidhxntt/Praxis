/**
 * Smart/Sphere · landing page, for Angular.
 *
 * The page itself (markup, CSS, film, events, cleanup) is sphere-core.ts beside
 * this file, shared with every framework Praxis generates. This
 * standalone component mounts the core into its own element and hands it every
 * input change.
 *
 * Inputs: see Props in sphere-core.ts (brand, cta, href, media).
 * onAction is the output (action).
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
import { mount, type Mounted, type Props } from "./sphere-core";

@Component({
  selector: "praxis-sphere",
  template: "",
  styles: [":host { display: block; }"],
})
export class Sphere implements AfterViewInit, OnChanges, OnDestroy {
  @Input() brand?: string;
  @Input() cta?: string;
  @Input() href?: string;
  @Input() media?: string;
  @Output() readonly action = new EventEmitter<string>();

  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private page?: Mounted;

  ngAfterViewInit(): void {
    this.page = mount(this.host.nativeElement, this.props());
  }

  ngOnChanges(): void {
    this.page?.update(this.props());
  }

  ngOnDestroy(): void {
    this.page?.destroy();
    this.page = undefined;
  }

  private props(): Props {
    return {
      brand: this.brand,
      cta: this.cta,
      href: this.href,
      media: this.media,
      onAction: (value) => this.action.emit(value),
    };
  }
}
