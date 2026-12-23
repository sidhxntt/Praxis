/**
 * SAYSO · website hero, for Angular.
 *
 * The hero itself (markup, CSS, the device and its canvas grill, events,
 * cleanup) is sayso-core.ts beside this file, shared with every framework
 * Praxis generates. This standalone component mounts the core into its own
 * element and hands it every input change.
 *
 *   <praxis-sayso />
 *   <praxis-sayso tone="#1f4fff" set="work" (speak)="start()" (send)="build($event)" />
 *
 * Inputs: see sayso-core.ts (brand, line, line2, cta, tone, set, sound,
 * autoplay); holding the white key emits (speak), sending emits (send) with
 * the request.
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
import { mount, type Hero, type Props } from "./sayso-core";

@Component({
  selector: "praxis-sayso",
  template: "",
  styles: [":host { display: block; }"],
})
export class Sayso implements AfterViewInit, OnChanges, OnDestroy {
  @Input() brand?: string;
  @Input() line?: string;
  @Input() line2?: string;
  @Input() cta?: string;
  @Input() tone?: string;
  @Input() set?: "everyday" | "work";
  @Input() sound?: boolean;
  @Input() autoplay?: boolean;
  @Output() readonly speak = new EventEmitter<void>();
  @Output() readonly send = new EventEmitter<string>();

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
      line2: this.line2,
      cta: this.cta,
      tone: this.tone,
      set: this.set,
      sound: this.sound,
      autoplay: this.autoplay,
      onSpeak: () => this.speak.emit(),
      onSend: (text) => this.send.emit(text),
    };
  }
}
