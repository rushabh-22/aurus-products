import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/router';
import Login from './Login';
import Register from './Register';

const AuthForm = ({ onAgentOnboardingToggle }) => {

    const router = useRouter();
    const hasApplicantInviteRef = useMemo(() => {
        const ref = Array.isArray(router.query.ref) ? router.query.ref[0] : router.query.ref;
        const inviteType = Array.isArray(router.query.invite_type)
            ? router.query.invite_type[0]
            : router.query.invite_type;
        return Boolean(ref) && inviteType !== 'workspace_member';
    }, [router.query.invite_type, router.query.ref]);
    const [isLogin, setIsLogin] = useState(() => !hasApplicantInviteRef);

    useEffect(() => {
        if (hasApplicantInviteRef) {
            setIsLogin(false);
        }
    }, [hasApplicantInviteRef]);

    if (isLogin) {
        return <Login register={() => setIsLogin(false)} onAgentOnboardingToggle={onAgentOnboardingToggle} />
    } else {
        return <Register login={() => setIsLogin(true)} />
    }

}

export default AuthForm
