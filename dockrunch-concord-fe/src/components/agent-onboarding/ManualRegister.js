import RegisterForm from './RegisterForm';
import { manrope } from '@/utils/fonts';
import styles from '@/styles/agentOnboarding.module.css';

const ManualRegister = ({ handleGoogleSignIn, loading, registrationType, onComplete, onClose }) => {

    return (
        <>
            <RegisterForm registrationType={registrationType} onComplete={onComplete} onClose={onClose} />
            <div className={["text-center mt-8", manrope.className].join(' ')}>
                <div className="relative">
                    <div className="absolute inset-0 flex items-center">
                        <div className="w-full border-t border-gray-300"></div>
                    </div>
                    <div className="relative flex justify-center text-sm">
                        <span className="px-2 bg-white text-gray-500">Or sign up with</span>
                    </div>
                </div>
                <div className="mt-4 grid grid-cols-3 gap-3">
                    <button
                        type="button"
                        className={["py-2 px-4 rounded-md text-sm font-medium transition-colors", styles.btnAccent].join(' ')}
                        onClick={handleGoogleSignIn}
                        disabled={loading}
                    >
                        Google
                    </button>
                    <button type="button" className={["py-2 px-4 rounded-md text-sm font-medium transition-colors", styles.btnAccent].join(' ')}>
                        LinkedIn
                    </button>
                    <button type="button" className={["py-2 px-4 rounded-md text-sm font-medium transition-colors", styles.btnAccent].join(' ')}>
                        Microsoft
                    </button>
                </div>
            </div>
        </>
    )
}

export default ManualRegister
