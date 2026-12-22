import { ErrorHandler } from "@angular/core";
import { bootstrapApplication } from "@angular/platform-browser";
import { App } from "./app/app";
import { AppErrorHandler } from "./app/error-handler";
import { NotFound } from "./app/not-found";

// The starter has no router: the home page answers "/" and every other path
// shows NotFound (the hosts and the Docker image send unknown paths here).
const home = ["/", "/index.html"].includes(window.location.pathname);

bootstrapApplication(home ? App : NotFound, {
  providers: [{ provide: ErrorHandler, useClass: AppErrorHandler }],
}).catch((error: unknown) => console.error(error));
