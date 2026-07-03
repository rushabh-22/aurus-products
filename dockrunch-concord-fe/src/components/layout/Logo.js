import styles from '@/styles/navbar.module.css';

const Logo = () => {
    return (
        <div className={styles["logo"]}>
            <div className={styles["rubiks-cube"]}>
                <div className={`${styles["cube-face"]} ${styles["front"]}`}>
                    <div className={styles["cube-piece"]}></div>
                    <div className={styles["cube-piece"]}></div>
                    <div className={styles["cube-piece"]}></div>
                    <div className={styles["cube-piece"]}></div>
                </div>
                <div className={`${styles["cube-face"]} ${styles["back"]}`}>
                    <div className={styles["cube-piece"]}></div>
                    <div className={styles["cube-piece"]}></div>
                    <div className={styles["cube-piece"]}></div>
                    <div className={styles["cube-piece"]}></div>
                </div>
                <div className={`${styles["cube-face"]} ${styles["right"]}`}>
                    <div className={styles["cube-piece"]}></div>
                    <div className={styles["cube-piece"]}></div>
                    <div className={styles["cube-piece"]}></div>
                    <div className={styles["cube-piece"]}></div>
                </div>
                <div className={`${styles["cube-face"]} ${styles["left"]}`}>
                    <div className={styles["cube-piece"]}></div>
                    <div className={styles["cube-piece"]}></div>
                    <div className={styles["cube-piece"]}></div>
                    <div className={styles["cube-piece"]}></div>
                </div>
                <div className={`${styles["cube-face"]} ${styles["top"]}`}>
                    <div className={styles["cube-piece"]}></div>
                    <div className={styles["cube-piece"]}></div>
                    <div className={styles["cube-piece"]}></div>
                    <div className={styles["cube-piece"]}></div>
                </div>
                <div className={`${styles["cube-face"]} ${styles["bottom"]}`}>
                    <div className={styles["cube-piece"]}></div>
                    <div className={styles["cube-piece"]}></div>
                    <div className={styles["cube-piece"]}></div>
                    <div className={styles["cube-piece"]}></div>
                </div>
            </div>
            <span className={styles["logo-text"]}>DoKrunch</span>
        </div>
    )
}

export default Logo