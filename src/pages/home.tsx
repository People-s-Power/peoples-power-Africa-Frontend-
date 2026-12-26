import { GetServerSideProps } from "next"

/* /home was retired on 26 Dec 2026: its hero is now the main page at "/". Old links redirect there. */
const Home = (): null => null
export default Home

export const getServerSideProps: GetServerSideProps = async () => ({
	redirect: { permanent: true, destination: "/" },
})
