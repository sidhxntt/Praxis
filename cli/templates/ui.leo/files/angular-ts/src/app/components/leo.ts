/**
 * LEO · website hero, for Angular.
 *
 * The hero itself (markup, CSS, the head turn, the dolly, the prints, events,
 * cleanup) is leo-core.ts beside this file, shared with every framework Praxis
 * generates. This standalone component mounts the core into its own element
 * and hands it every input change.
 *
 *   <praxis-leo />
 *   <praxis-leo ink="#1f3fd6" name="Leo" (ctaPress)="onCta()" />
 *
 * Inputs: see leo-core.ts (ink, ground, name, fullName, line, cta, body,
 * heads, prints, roll, sound); the main button emits (ctaPress).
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
import { mount, type Hero, type Props } from "./leo-core";

@Component({
  selector: "praxis-leo",
  template: "",
  styles: [":host { display: block; }"],
})
export class Leo implements AfterViewInit, OnChanges, OnDestroy {
  @Input() ink?: string;
  @Input() ground?: string;
  @Input() name?: string;
  @Input() fullName?: string;
  @Input() line?: string;
  @Input() cta?: string;
  @Input() body?: string;
  @Input() heads?: string;
  @Input() prints?: string;
  @Input() roll?: number;
  @Input() sound?: boolean;
  // The button's event; named apart from the `cta` label input.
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
      ink: this.ink,
      ground: this.ground,
      name: this.name,
      fullName: this.fullName,
      line: this.line,
      cta: this.cta,
      body: this.body,
      heads: this.heads,
      prints: this.prints,
      roll: this.roll,
      sound: this.sound,
      onCta: () => this.ctaPress.emit(),
    };
  }
}
