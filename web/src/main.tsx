import { render } from "preact";
import "./styles.css";
import { App } from "./App";
import { initLanguage } from "./i18n";
import { startLoading } from "./store";

startLoading();
initLanguage().then(() => render(<App />, document.getElementById("app")!));
