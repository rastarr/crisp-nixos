import ReactDOM from "react-dom/client";
import App from "./App";
import "./styles.css";

// No React.StrictMode: double-invoked effects would open two RTM sockets,
// and Crisp connection limits flag that as misuse.
ReactDOM.createRoot(document.getElementById("root")!).render(<App />);
