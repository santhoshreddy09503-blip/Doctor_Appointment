
pipeline {
    agent any

    tools {
        nodejs 'Node.js 22.x'
    }

    stages {
        stage('Checkout') {
            steps {
                echo 'Checking out Doctor Appointment project'
                checkout scm
            }
        }

        stage('Check Versions') {
            steps {
                sh '''
                    node -v
                    npm -v
                '''
            }
        }

        stage('Install Backend Dependencies') {
            steps {
                dir('services/api') {
                    sh 'npm ci'
                }
            }
        }

        stage('Backend Tests') {
            steps {
                sh 'npm --prefix services/api test --if-present'
            }
        }

        stage('Install Frontend Dependencies') {
            steps {
                dir('services/web') {
                    sh 'npm ci'
                }
            }
        }

        stage('Build Frontend') {
            steps {
                sh 'npm --prefix services/web run build'
            }
        }

        stage('Deploy to EC2') {
            steps {
                echo 'Deploying application to production EC2'
                sh '''
                    sudo -n /usr/local/sbin/deploy-doctor-appointment
                '''
            }
        }
    }

    post {
        success {
            echo 'Doctor Appointment build and deployment completed successfully!'
        }

        failure {
            echo 'Pipeline failed. Check the Jenkins console output.'
        }
    }
}



    
