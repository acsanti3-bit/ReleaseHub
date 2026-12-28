import "./Header.css";
import Clock from "../Clock";

function Header() {
  return (
    <header className="header">
      <div className="header-left">
        <h1>IWS ReleaseHub</h1>
      </div>

      <Clock />
    </header>
  );
}

export default Header;
