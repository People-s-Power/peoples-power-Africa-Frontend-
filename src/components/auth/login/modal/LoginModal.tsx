import { SignupCom } from "components/auth/signup/Signup";
import React, { useState } from "react";
import { Modal } from "rsuite";
import LoginComp from "../LoginComp";

const LoginModal = ({
	show,
	onHide,
}: {
	show: boolean;
	onHide(): void;
}): JSX.Element => {
	const [isLogin, setIsLogin] = useState(true);
	return (
		<Modal open={show} onClose={onHide} size="sm">
			<Modal.Header>
				<Modal.Title className="fw-bold text-center fs-3">{isLogin ? "Log in" : "Create your free account"}</Modal.Title>
			</Modal.Header>
			<Modal.Body>
				{/* .pp-auth gives the shared form styles (focus rings, checkboxes) from styles/_signup.scss */}
				<div className="pp-auth">
					{isLogin ? (
						<LoginComp onSuccess={() => window.location.reload()} />
					) : (
						<SignupCom text="Create account" onSucess={(d) => console.log(d)} />
					)}
				</div>
				<div className="text-center">
					<button
						className="btn text-primary"
						onClick={() => setIsLogin(!isLogin)}
					>
						{isLogin ? "New here? Create an account" : "Already have an account? Log in"}
					</button>
				</div>
			</Modal.Body>
		</Modal>
	);
};

export default LoginModal;
