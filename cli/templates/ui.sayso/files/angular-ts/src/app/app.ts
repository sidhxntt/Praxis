import { Component } from "@angular/core";
import { Sayso } from "./components/sayso";

@Component({
  selector: "app-root",
  imports: [Sayso],
  templateUrl: "./app.html",
})
export class App {}
