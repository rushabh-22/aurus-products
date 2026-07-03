import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import Image from 'next/image';
import check from '@/assets/circle-check.png';

const StatusBox = ({ status }) => {

    const statusStyleNames = {
        pending: 'statusInProgress',
        validated: 'statusCompleted',
        error: 'statusRejected'
    }

    const cName = ['status', statusStyleNames[status]].join(' ');

    let statusText = status[0].toUpperCase() + status.slice(1);
    switch (status) {
        case 'error':
            statusText = 'Needs Review';
            break;
        case 'pending':
            statusText = 'Pending';
            break;
        case 'validated':
        default:
            statusText = 'Validated';
    }

    return (
        <span className={cName}>
            {status === 'validated'
                ? <Image src={check} alt={statusText} height={20} width={20} />
                : status === 'pending'
                    ? <FontAwesomeIcon icon='clock' />
                    : <FontAwesomeIcon icon='circle-exclamation' />
            }
            {statusText}
        </span>
    )
}
 

export default StatusBox