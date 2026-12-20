import { Component } from "@angular/core";

@Component({
  selector: "praxis-button",
  standalone: true,
  template: '<button class="inline-flex min-h-11 items-center justify-center rounded-control bg-primary px-5 py-2.5 type-label-md text-primary-foreground transition-colors duration-(--duration-state-change) ease-state-change motion-reduce:transition-none hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"><ng-content /></button>',
})
export class PraxisButton {}
