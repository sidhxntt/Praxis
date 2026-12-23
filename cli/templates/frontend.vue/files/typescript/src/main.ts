import { createApp, h } from "vue";
import App from "./App.vue";
import ErrorBoundary from "./ErrorBoundary.vue";
import NotFound from "./NotFound.vue";
import "./index.css";

// The starter has no router: the home page answers "/" and every other path
// shows NotFound (the hosts and the Docker image send unknown paths here).
const home = [import.meta.env.BASE_URL, `${import.meta.env.BASE_URL}index.html`].includes(window.location.pathname);
const Page = home ? App : NotFound;

createApp({ render: () => h(ErrorBoundary, null, { default: () => h(Page) }) }).mount("#app");
