/**
 * JUNO · website hero, for Angular.
 *
 * The hero itself (markup, CSS, the desk you can touch, events, cleanup) is
 * juno-core.ts beside this file, shared with every framework Praxis
 * generates. This standalone component mounts the core into its own element
 * and hands it every input change.
 *
 *   <praxis-juno />
 *   <praxis-juno name="MIRA" frame="#2f6bff" paper="grid" (ctaPress)="onCta()" />
 *
 * Inputs: see juno-core.ts (name, line, cta, frame, paper, portrait, street,
 * desk, sound); the button emits (ctaPress), since (cta) is the input's name.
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
import { mount, type Hero, type Props } from "./juno-core";

@Component({
  selector: "praxis-juno",
  template: "",
  styles: [":host { display: block; }"],
})
export class Juno implements AfterViewInit, OnChanges, OnDestroy {
  @Input() name?: string;
  @Input() line?: [string, string];
  @Input() cta?: string;
  @Input() frame?: string;
  @Input() paper?: "lined" | "grid" | "plain";
  @Input() portrait?: string;
  @Input() street?: string;
  @Input() desk?: string;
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
      name: this.name,
      line: this.line,
      cta: this.cta,
      frame: this.frame,
      paper: this.paper,
      portrait: this.portrait,
      street: this.street,
      desk: this.desk,
      sound: this.sound,
      onCta: () => this.ctaPress.emit(),
    };
  }
}
