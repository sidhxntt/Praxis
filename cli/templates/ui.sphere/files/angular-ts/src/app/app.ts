import { Component } from "@angular/core";
import { Sphere } from "./components/sphere";

@Component({
  selector: "app-root",
  imports: [Sphere],
  templateUrl: "./app.html",
})
export class App {}
