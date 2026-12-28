import { Component } from "@angular/core";
import { Duck } from "./components/duck";

@Component({
  selector: "app-root",
  imports: [Duck],
  templateUrl: "./app.html",
})
export class App {}
