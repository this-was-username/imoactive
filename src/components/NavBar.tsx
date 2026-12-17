import "./NavBar.css";

function Navbar() {
    return (
        <nav className="navbar">
            <div className="navbar-logo">
                ImoActive
            </div>

            <ul className="navbar-menu">
                <li><span>File</span></li>
                <li><span>Edit</span></li>
            </ul>
        </nav>
    );
}

export default Navbar;