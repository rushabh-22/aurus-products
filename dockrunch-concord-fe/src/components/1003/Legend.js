import styles from '@/styles/1003.module.css';

const Legend = () => {

    return (
        <div className={styles.legend}>
            {/* <h3>
                Status Legend
            </h3> */}
            <div className={styles.legendItems}>
                 <div>
                    <span style={{ border: '2px solid var(--success)' }} />
                    <span>Complete</span>
                </div>               
                <div>
                    <span style={{ border: '2px solid var(--warning)' }} />
                    <span>In Progress</span>
                </div>
                <div>
                    <span className=' rounded-sm' style={{ border: '2px solid var(--danger)' }} />
                    <span>Pending</span>
                </div>
            </div>
        </div>
    )
}

export default Legend