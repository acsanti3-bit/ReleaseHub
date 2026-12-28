import "./Header.css";
import Clock from "../Clock";
import logo from "../../assets/images/iws-logo-positive.png";

function Header() {
  return (
    <header className="header">

      <div className="header-left">

        <img
          src={logo}
          alt="Logo IWS"
          className="logo"
        />

        <div>

          <h1>IWS ReleaseHub</h1>

          <p>Gestão de releases e compatibilidade</p>

        </div>

      </div>

      <Clock />

    </header>
  );
}

export default Header;