/**
 * HANA · website hero, for Angular.
 *
 * The hero itself (markup, CSS, the WebGL glass, events, cleanup) is
 * hana-core.ts beside this file, shared with every framework Praxis
 * generates. This standalone component mounts the core into its own element
 * and hands it every input change.
 *
 *   <praxis-hana />
 *   <praxis-hana [flutes]="18" [drift]="1.4" cta="Book Hana" (book)="onBook()" />
 *
 * Inputs: see hana-core.ts (name, cta, flutes, drift, backdrop, portrait,
 * sound); "Book a talk" emits (book).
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
import { mount, type Hero, type Props } from "./hana-core";

@Component({
  selector: "praxis-hana",
  template: "",
  styles: [":host { display: block; }"],
})
export class Hana implements AfterViewInit, OnChanges, OnDestroy {
  @Input() name?: string;
  @Input() cta?: string;
  @Input() flutes?: number;
  @Input() drift?: number;
  @Input() backdrop?: string;
  @Input() portrait?: string;
  @Input() sound?: boolean;
  @Output() readonly book = new EventEmitter<void>();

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
      name: this.name,
      cta: this.cta,
      flutes: this.flutes,
      drift: this.drift,
      backdrop: this.backdrop,
      portrait: this.portrait,
      sound: this.sound,
      onBook: () => this.book.emit(),
    };
  }
}
