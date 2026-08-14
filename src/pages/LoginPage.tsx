import { USERS } from "../datas/users";
import type { User } from "../types/user";

interface LoginPageProps {
  onLogin: (user: User) => Promise<void>;
}
const LoginPage: React.FC<LoginPageProps> = ({ onLogin }) => {
  return (
    <div>
      {USERS.map((x) => (
        <div
          onClick={() => onLogin(x)}
          style={{
            padding: "10px",
            borderRadius: "10px",
            border: "1px solid #ccc",
          }}
        >
          <p>ID: {x.id}</p>
          <p>{x.name}</p>
        </div>
      ))}
    </div>
  );
};

export default LoginPage;
